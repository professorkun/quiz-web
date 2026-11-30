/**
 * 安全富文本渲染管线（T2-8），纯函数，可单测。
 *
 * 顺序：公式占位 → Markdown（含代码高亮）→ 还原公式 → **一次性** DOMPurify 清洗。
 * 所有来自题库的 HTML 都必须经过最后这一道清洗，业务代码不得自己注入 HTML。
 *
 * 公式约定：行间 `$$...$$`、内联 `\(...\)`。
 * **刻意不支持 `$...$`**：题库题干里有 `${pageContext.request.contextPath}` 这类
 * JSP EL 表达式，按 `$` 配对会把它们当成公式切碎。这是一条有真实依据的内容约定。
 */

import DOMPurifyFactory from "dompurify";
import { marked, Renderer } from "marked";

import type { Highlighter } from "./highlighter";
import type { MathRenderer } from "./math";
import { scanMath } from "./mathScan";

export interface RichTextRenderOptions {
  /** 只渲染行内内容（填空题干片段、采分点），不产生 <p>/<pre> 块 */
  readonly inline?: boolean;
  /** 注入 window，便于 Node/jsdom 测试；浏览器默认取全局 */
  readonly window?: Window;
  /**
   * 公式渲染器（KaTeX 懒加载后传入）。
   * 不传时公式**原样输出**——这是两帧渲染的首帧，等加载完再重渲染；
   * 同时保证 SSR / 无 DOM 环境不会因为缺 KaTeX 丢内容。
   */
  readonly math?: MathRenderer;
  /** 代码高亮器（highlight.js 懒加载后传入）；不传时输出纯文本代码 */
  readonly highlight?: Highlighter;
}

interface PurifyLike {
  sanitize(dirty: string, config: Record<string, unknown>): string;
  addHook?: (name: string, cb: (node: Element, data: Record<string, unknown>) => void) => void;
}

const MATH_PREFIX = "QZMATH7f3a";
const MATH_SUFFIX = "TOKEN";
const MATH_PATTERN = new RegExp(`${MATH_PREFIX}(\\d+)${MATH_SUFFIX}`, "g");

/** 严格白名单：只允许排版类标签；脚本、事件属性、外链协议一律不给过 */
const PURIFY_CONFIG: Record<string, unknown> = {
  ALLOWED_TAGS: [
    "p", "br", "strong", "em", "b", "i", "u", "s", "del", "mark",
    "code", "pre", "span", "div", "ul", "ol", "li", "blockquote",
    "h1", "h2", "h3", "h4", "h5", "h6", "hr", "sup", "sub",
    "table", "thead", "tbody", "tr", "th", "td", "a", "img",
  ],
  ALLOWED_ATTR: [
    "class", "href", "title", "style", "aria-hidden", "aria-label", "role", "target", "rel",
    "src", "alt", "width", "height", "loading", "decoding",
  ],
  FORBID_TAGS: [
    "script", "style", "iframe", "object", "embed", "form", "input",
    "textarea", "button", "svg", "math", "link", "meta", "base",
  ],
  FORBID_ATTR: [
    "onerror", "onload", "onclick", "onmouseover", "onfocus", "onblur",
    "onchange", "onsubmit", "srcdoc", "formaction",
  ],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: true,
  ALLOW_UNKNOWN_PROTOCOLS: false,
  RETURN_TRUSTED_TYPE: false,
};

let cached: { win: Window; purify: PurifyLike } | undefined;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getPurify(win: Window): PurifyLike {
  if (cached?.win === win) return cached.purify;
  // DOMPurify 3.x：浏览器里默认导出是已绑定实例，Node 里是工厂函数，两种都兼容
  const factory = DOMPurifyFactory as unknown as ((w: Window) => PurifyLike) | PurifyLike;
  const purify = typeof factory === "function" ? factory(win) : factory;
  // 第二道防线：即使 URI 白名单将来被放宽，属性值里出现 javascript:/expression()
  // 也直接丢掉整个属性（覆盖 style="background:url(javascript:...)" 这类变体）
  purify.addHook?.("uponSanitizeAttribute", (_node, raw) => {
    const data = raw as { attrName: string; attrValue: string; keepAttr: boolean };
    if (/javascript\s*:|vbscript\s*:|expression\s*\(/i.test(data.attrValue)) {
      data.keepAttr = false;
    }
  });
  // 图片只允许站内相对路径与内嵌位图：题库插图随应用发布，
  // 外链（http/https/协议相对/file）会让页面产生第三方请求，整节点丢弃。
  purify.addHook?.("uponSanitizeElement", (node) => {
    const tag = (node?.nodeName ?? "").toLowerCase();
    if (tag !== "img") return;
    const src = (node.getAttribute("src") ?? "").trim();
    const embedded = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i.test(src);
    const relative = !/^[a-z][a-z0-9+.-]*:/i.test(src) && !src.startsWith("//");
    if (!embedded && !relative) node.parentNode?.removeChild(node);
  });
  cached = { win, purify };
  return purify;
}

/**
 * 先把公式换成占位符，避免 LaTeX 里的 `_`、`{` 被 Markdown 吃掉。
 * 没有渲染器时保留原文（转义后），等第二帧 KaTeX 到位再替换。
 */
function extractMath(
  source: string,
  math: MathRenderer | undefined,
): { text: string; math: string[] } {
  const mathHtml: string[] = [];
  const token = (html: string): string => {
    const i = mathHtml.push(html) - 1;
    return `${MATH_PREFIX}${i}${MATH_SUFFIX}`;
  };

  // 与 RichText 的「要不要加载 KaTeX」共用同一个扫描器，避免判定与渲染两套口径
  const { spans } = scanMath(source);
  let text = "";
  let cursor = 0;
  for (const span of spans) {
    text += source.slice(cursor, span.start);
    const rendered = math?.(span.tex, span.displayMode) ?? null;
    // 没有渲染器时按原文（含分隔符）输出，保证首帧不丢内容
    const html = rendered ?? escapeHtml(source.slice(span.start, span.end));
    text += span.displayMode ? `\n\n${token(html)}\n\n` : token(html);
    cursor = span.end;
  }
  text += source.slice(cursor);
  return { text, math: mathHtml };
}

function makeRenderer(highlight: Highlighter | undefined): Renderer {
  const renderer = new Renderer();
  renderer.code = ({ text, lang }) => {
    const language = (lang ?? "").split(/\s+/)[0] ?? "";
    const highlighted = highlight?.(text, language) ?? null;
    const inner = highlighted ?? escapeHtml(text);
    const cls = highlighted === null ? "" : "hljs ";
    return `<pre><code class="${cls}language-${escapeHtml(language || "text")}">${inner}</code></pre>`;
  };
  return renderer;
}

/**
 * 把题库文本渲染成**已清洗**的 HTML 字符串。
 * 没有 DOM 环境时降级为纯转义文本（宁可不渲染，也不能输出未清洗内容）。
 */
export function renderRichText(source: string, options: RichTextRenderOptions = {}): string {
  const win = options.window ?? (typeof window === "undefined" ? undefined : window);
  if (win === undefined) return escapeHtml(source);

  const { text, math } = extractMath(source, options.math);
  const markedOptions = {
    renderer: makeRenderer(options.highlight),
    async: false as const,
    breaks: true,
    gfm: true,
  };
  const parsed = options.inline === true
    ? marked.parseInline(text, markedOptions)
    : marked(text, markedOptions);
  const withMath = String(parsed).replace(
    MATH_PATTERN,
    (_m, index: string) => math[Number(index)] ?? "",
  );
  return getPurify(win).sanitize(withMath, PURIFY_CONFIG);
}
