import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MainlinePaging } from "../src/pages/ResponseRiskMainlineSection.js";

/** 只看控件的可点击状态：续页只按服务端游标出现，不自动读尽目录。 */
const buttonTags = (html: string): readonly string[] => html.match(/<button[^>]*>/g) ?? [];

describe("风险主线面板的有界续页", () => {
  it("首屏没有游标时不能返回首屏，读面给出后续游标时可翻页", () => {
    const html = renderToStaticMarkup(
      <MainlinePaging
        block="tasks"
        cursor={undefined}
        nextCursor="cursor-2"
        onFirst={() => undefined}
        onNext={() => undefined}
      />,
    );
    expect(html).toContain('data-response-mainline-paging="tasks"');
    const buttons = buttonTags(html);
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toContain("disabled");
    expect(buttons[1]).not.toContain("disabled");
  });

  it("读面读尽后不能再翻页，已翻页时可回到首屏", () => {
    const html = renderToStaticMarkup(
      <MainlinePaging
        block="warnings"
        cursor="cursor-2"
        nextCursor={undefined}
        onFirst={() => undefined}
        onNext={() => undefined}
      />,
    );
    expect(html).toContain('data-response-mainline-paging="warnings"');
    const buttons = buttonTags(html);
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).not.toContain("disabled");
    expect(buttons[1]).toContain("disabled");
  });
});
