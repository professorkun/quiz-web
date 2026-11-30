// @vitest-environment jsdom
/**
 * 组成原理题库自检：题量、题型分段、图片引用都能落到真实文件，
 * 且经富文本管线渲染后图片仍在（渲染白名单放开 img 的直接验收）。
 */

import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { renderRichText } from "../components/renderRichText";
import { computerOrgBank } from "./computerOrgBank";

// vitest 的 jsdom 环境下 import.meta.url 不是 file: 协议，按包根目录定位 public
const PUBLIC_DIR = resolve(process.cwd(), "public") + "/";

const IMG_PATTERN = /!\[[^\]]*\]\((\.\/banks\/[^)\s]+)\)/g;

function imagesIn(text: string): string[] {
  return Array.from(text.matchAll(IMG_PATTERN), (m) => m[1]!);
}

const allText = computerOrgBank.questions
  .map((q) => [q.stem, q.explanation ?? "", ...("rubric" in q ? q.rubric.map((p) => p.text) : [])].join("\n"))
  .join("\n");

describe("组成原理题库", () => {
  it("102 题：单选 37、判断 30、简答 35", () => {
    const count = (type: string) => computerOrgBank.questions.filter((q) => q.type === type).length;
    expect(computerOrgBank.questions).toHaveLength(102);
    expect(count("single_choice")).toBe(37);
    expect(count("true_false")).toBe(30);
    expect(count("short_answer")).toBe(35);
    expect(computerOrgBank.manifest.questionCount).toBe(102);
  });

  it("每个题号在题库内唯一，且都挂在 9 个章节知识点之一", () => {
    const ids = computerOrgBank.questions.map((q) => q.questionId);
    expect(new Set(ids).size).toBe(ids.length);
    const topics = new Set(computerOrgBank.manifest.topics.map((t) => t.topicId));
    expect(topics.size).toBe(9);
    for (const question of computerOrgBank.questions) {
      expect(question.topicIds.length).toBeGreaterThan(0);
      for (const topic of question.topicIds) expect(topics.has(topic)).toBe(true);
    }
  });

  it("17 张插图全部指向真实存在的站内文件", () => {
    const refs = imagesIn(allText);
    expect(refs).toHaveLength(17);
    for (const ref of refs) {
      const relative = ref.replace(/^\.\//, "");
      expect(existsSync(PUBLIC_DIR + relative), ref).toBe(true);
    }
  });

  it("题干自身引用图的题目，图已在题干而非只在解析（Q5/Q6）", () => {
    const q5 = computerOrgBank.questions.find((q) => q.questionId === "computerorg:single_choice:005")!;
    const q6 = computerOrgBank.questions.find((q) => q.questionId === "computerorg:single_choice:006")!;
    expect(imagesIn(q5.stem)).toEqual(["./banks/computerorg/figt1.png"]);
    expect(imagesIn(q6.stem)).toEqual(["./banks/computerorg/fig2-1.png"]);
    expect(imagesIn(q5.explanation ?? "")).toHaveLength(0);
    expect(imagesIn(q6.explanation ?? "")).toHaveLength(0);
  });

  it("图片经富文本渲染后保留，路径仍是站内相对路径", () => {
    const html = renderRichText("![图](.\/banks\/computerorg\/figt1.png)");
    expect(html).toContain('<img src="./banks/computerorg/figt1.png"');
  });

  it("考试模板分值自洽：20×1 + 10×1 + 10×7 = 100", () => {
    const template = computerOrgBank.manifest.examTemplates[0]!;
    const total = template.sections.reduce((sum, s) => sum + s.count * s.scoreEach, 0);
    expect(total).toBe(template.totalScore);
    expect(total).toBe(100);
  });
});