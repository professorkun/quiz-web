/**
 * 题干渲染的唯一入口：由题型定义决定题干画在哪。
 *
 * 为什么单独抽出来：填空题、完形填空的题干要嵌输入框，由渲染器自己画；
 * 其余题型交给外层页面画统一的大字号题干。练习页、模考页、题库预览
 * 原来各写一份同样的判断，题库页那份忘了画，于是选择/判断/代码/简答
 * 这几类题在预览里只剩下选项或输入框，看不到题干。
 */
import { getQuestionType, type Question } from "@quiz/core";

import { RichText } from "./RichText";

export interface QuestionStemProps {
  readonly question: Question;
  /** 预览层可放宽行宽（练习页保持默认 72ch） */
  readonly className?: string;
}

export function QuestionStem(props: QuestionStemProps): React.ReactElement | null {
  if (getQuestionType(props.question.type).stemInRenderer === true) return null;
  return (
    <div className={props.className === undefined ? "stem" : `stem ${props.className}`}>
      <RichText text={props.question.stem} />
    </div>
  );
}
