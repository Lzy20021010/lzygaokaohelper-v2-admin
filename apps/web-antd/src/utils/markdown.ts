import MarkdownIt from 'markdown-it';

/**
 * 统一 Markdown 渲染器（M4-C1）
 *
 * html:false  ⇒ 禁止原始 HTML 穿透。报告正文由 LLM 生成，属不可信内容，
 *               开 html 等于把 XSS 入口交给大模型输出。
 * linkify:true⇒ 裸 URL 自动转 <a>（markdown-it 自带 validateLink 会拒绝 javascript:）
 * breaks:true ⇒ 单换行渲染为 <br>，贴合 LLM 输出的分段习惯
 */
const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
});

export function renderMarkdown(source?: null | string): string {
  if (!source) {
    return '';
  }
  return md.render(String(source));
}