import { useEffect, useRef, type ReactNode } from "react";

/**
 * CH-9 精确复核的全屏承载（design D-10）。
 *
 * 覆盖层只负责承载与焦点：业务事实全部来自被包裹的同一正文，它自己不读、不写、不缓存。
 * 页内打开与刷新直达使用同一个视图：没有背景时它就是整页，失败时保持打开与真实 URL。
 */
export interface ReviewOverlayPropsV1 {
  /** 被承载的复核正文；同一份正文在页内与直达两种场景下复用。 */
  readonly children: ReactNode;
  /** 关闭动作：回到合法背景地址，或在没有合法背景时离开复核。 */
  readonly onClose: () => void;
  /** 是否存在合法背景地址；没有时关闭动作直接离开复核视图。 */
  readonly hasBackground: boolean;
}

export const ReviewOverlay = ({
  children,
  onClose,
  hasBackground,
}: ReviewOverlayPropsV1): ReactNode => {
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  // 打开前的焦点位置：关闭时它仍在页面上就还给它，否则还给主标题。
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    openerRef.current =
      typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null);
    const dialog = dialogRef.current;
    dialog?.showModal();
    // 打开时把焦点交给覆盖层自身，键盘用户因此不会停在背景页面的旧位置。
    (headingRef.current ?? closeRef.current)?.focus({ preventScroll: true });
    return () => {
      dialog?.close();
      const opener = openerRef.current;
      if (opener !== null && opener.isConnected && typeof opener.focus === "function") {
        opener.focus({ preventScroll: true });
        return;
      }
      // 原焦点已随背景一起失效：焦点交回主标题，键盘用户不会落回页面外。
      const main = typeof document === "undefined" ? null : document.querySelector("main");
      const fallback = main?.querySelector<HTMLElement>("h1, h2");
      fallback?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={dialogRef}
      className="review-overlay"
      data-review-overlay="true"
      data-has-background={hasBackground ? "true" : "false"}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      aria-modal="true"
      aria-label="精确复核"
    >
      <header className="review-overlay-bar">
        <h2 ref={headingRef} tabIndex={-1} className="review-overlay-heading">
          复核
        </h2>
        <button
          ref={closeRef}
          aria-label="关闭复核"
          type="button"
          className="rv-overlay-close"
          onClick={onClose}
        >
          {hasBackground ? "返回上一页" : "返回决定队列"}
        </button>
      </header>
      <div className="review-overlay-body">{children}</div>
    </dialog>
  );
};
