import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { GlobalWorkerOptions, TextLayer, getDocument, type PDFDocumentProxy } from "pdfjs-dist";
import "pdfjs-dist/web/pdf_viewer.css";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { type SourceOriginalInfoV1, type SourceVersionRefV1 } from "@riskflow/contracts/ports";
import { readSourceOriginalBytes, sourceOriginalPath } from "../api/client.js";
import { useEngineering } from "../api/engineering.js";
import type { KindRef } from "../api/operations.js";
import { readSourceDocument } from "../api/documentWorkspace.js";
import type { MaterialOriginalRefV1 } from "@riskflow/contracts/common";
import {
  readMaterialDocument,
  readMaterialOriginalBytes,
  materialDocumentPath,
} from "../api/materials";
import "./DocumentOriginalView.css";

GlobalWorkerOptions.workerSrc = pdfWorker;

interface OriginalHighlight {
  readonly pageNumber?: number | undefined;
  readonly coordinate?:
    | { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
    | undefined;
}

function PdfOriginal({
  bytes,
  selectedPage,
  highlight,
}: {
  readonly bytes: Uint8Array;
  readonly selectedPage?: number | undefined;
  readonly highlight?: OriginalHighlight | undefined;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPage = selectedPage ?? Number(searchParams.get("page") ?? 1);
  const [document, setDocument] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(
    Number.isSafeInteger(initialPage) && initialPage >= 1 ? initialPage : 1,
  );
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState("");
  const [region, setRegion] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  }>();
  const textContainer = useRef<HTMLDivElement>(null);
  const locatedRegion = useRef<HTMLDivElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!document) return;
    const target = Number.isSafeInteger(initialPage) ? initialPage : 1;
    setPage(Math.max(1, Math.min(target, document.numPages)));
  }, [initialPage, document]);
  const goToPage = (target: number) => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set("page", String(target));
        next.delete("focusSegment");
        return next;
      },
      { replace: true },
    );
  };
  useEffect(() => {
    const target = locatedRegion.current;
    const container = pages.current;
    if (!region || !target || !container) return;
    const box = target.getBoundingClientRect();
    const viewport = container.getBoundingClientRect();
    if (box.top < viewport.top || box.bottom > viewport.bottom)
      container.scrollBy({ top: box.top - viewport.top - (viewport.height - box.height) / 2 });
    if (box.left < viewport.left || box.right > viewport.right)
      container.scrollBy({ left: box.left - viewport.left - (viewport.width - box.width) / 2 });
  }, [region]);
  useEffect(() => {
    setError(false);
    setDocument(undefined);
    const task = getDocument({
      data: bytes.slice(),
      cMapUrl: `${import.meta.env.BASE_URL}pdfjs/cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${import.meta.env.BASE_URL}pdfjs/standard_fonts/`,
      wasmUrl: `${import.meta.env.BASE_URL}pdfjs/wasm/`,
    });
    let active = true;
    void task.promise.then(
      (value) => {
        if (active) {
          setPage((v) => Math.min(v, value.numPages));
          setDocument(value);
        }
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => {
      active = false;
      void task.destroy();
    };
  }, [bytes]);
  useEffect(() => {
    if (document === undefined) return;
    let active = true;
    let cancel: (() => void) | undefined;
    void document
      .getPage(page)
      .then(async (value) => {
        if (!active || canvas.current === null) return;
        const viewport = value.getViewport({ scale: zoom });
        const box = highlight?.pageNumber === page ? highlight.coordinate : undefined;
        if (box) {
          const [a, b, c, d, e, f] = viewport.transform;
          const x = value.view[0]! + box.x;
          const y = value.view[3]! - box.y;
          const x0 = a! * x + c! * y + e!;
          const y0 = b! * x + d! * y + f!;
          const x1 = a! * (x + box.width) + c! * (y - box.height) + e!;
          const y1 = b! * (x + box.width) + d! * (y - box.height) + f!;
          setRegion({
            left: Math.min(x0!, x1!),
            top: Math.min(y0!, y1!),
            width: Math.abs(x1! - x0!),
            height: Math.abs(y1! - y0!),
          });
        } else setRegion(undefined);
        const target = canvas.current;
        target.width = viewport.width;
        target.height = viewport.height;
        const context = target.getContext("2d");
        if (context === null) return;
        const rendering = value.render({ canvas: target, canvasContext: context, viewport });
        let layer: TextLayer | undefined;
        cancel = () => {
          rendering.cancel();
          layer?.cancel();
        };
        const content = await value.getTextContent();
        if (active) {
          setText(content.items.flatMap((item) => ("str" in item ? [item.str] : [])).join(" "));
          if (textContainer.current !== null) {
            textContainer.current.replaceChildren();
            textContainer.current.style.setProperty("--scale-factor", String(zoom));
            textContainer.current.style.setProperty("--total-scale-factor", String(zoom));
            layer = new TextLayer({
              textContentSource: content,
              container: textContainer.current,
              viewport,
            });
            await layer.render();
          }
        }
        await rendering.promise;
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      cancel?.();
    };
  }, [document, page, zoom, highlight]);
  if (error) return <p role="alert">原件预览失败，可下载原文件查看。</p>;
  return (
    <div>
      <div className="original-toolbar">
        <button type="button" disabled={page <= 1} onClick={() => goToPage(page - 1)}>
          上一页
        </button>
        <span>{document === undefined ? "加载中" : `${page} / ${document.numPages}`}</span>
        <button
          type="button"
          disabled={document === undefined || page >= document.numPages}
          onClick={() => goToPage(page + 1)}
        >
          下一页
        </button>
        <button type="button" disabled={zoom <= 0.5} onClick={() => setZoom((v) => v - 0.25)}>
          缩小
        </button>
        <button type="button" disabled={zoom >= 2} onClick={() => setZoom((v) => v + 0.25)}>
          放大
        </button>
      </div>
      <div className="original-pages" ref={pages}>
        <div className="original-pdf-page">
          <canvas ref={canvas} aria-label={`原件第 ${page} 页`} />
          <div ref={textContainer} className="textLayer" />
          {region && (
            <div
              ref={locatedRegion}
              className="original-located-region"
              style={region}
              aria-label="所选资料段的原件位置"
            />
          )}
        </div>
        <span className="original-page-text" aria-live="polite">
          {text === "" ? "本页无可选择文字" : "可直接选择本页文字"}
        </span>
      </div>
    </div>
  );
}

export function DocumentOriginalView({
  sourceVersionRef,
  materialOriginalRef,
  initialPage,
  highlight,
}: (
  | { readonly sourceVersionRef: KindRef; readonly materialOriginalRef?: never }
  | { readonly materialOriginalRef: MaterialOriginalRefV1; readonly sourceVersionRef?: never }
) & {
  readonly initialPage?: number | undefined;
  readonly highlight?: OriginalHighlight | undefined;
}) {
  const { selector } = useEngineering();
  const [info, setInfo] =
    useState<
      Pick<SourceOriginalInfoV1, "sourceName" | "originalFileName" | "byteLength" | "previewKind">
    >();
  const [url, setUrl] = useState<string>();
  const [text, setText] = useState<string>();
  const [error, setError] = useState<string>();
  const [imageZoom, setImageZoom] = useState(1);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array>();
  useEffect(() => {
    if (!materialOriginalRef && (selector.projectId === null || !sourceVersionRef)) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setInfo(undefined);
    setUrl(undefined);
    setText(undefined);
    setError(undefined);
    setPdfBytes(undefined);
    void (async () => {
      const publicMetadata = materialOriginalRef
        ? await readMaterialDocument(
            materialOriginalRef.reference.entityId,
            materialOriginalRef.reference.versionId,
            { kind: "metadata" },
            controller.signal,
          )
        : undefined;
      if (materialOriginalRef && publicMetadata?.kind !== "metadata")
        throw new Error("CONTRACT_INVALID");
      const value =
        publicMetadata?.kind === "metadata"
          ? {
              sourceName: publicMetadata.metadata.name,
              originalFileName: publicMetadata.original.fileName,
              byteLength: publicMetadata.original.byteLength,
              previewKind:
                publicMetadata.original.mediaType === "application/pdf"
                  ? ("pdf" as const)
                  : publicMetadata.original.mediaType.startsWith("image/")
                    ? ("image" as const)
                    : publicMetadata.original.mediaType.startsWith("text/")
                      ? ("text" as const)
                      : ("download" as const),
            }
          : await (async () => {
              const metadata = await readSourceDocument(
                selector.projectId!,
                { kind: "metadata", sourceVersionRef: sourceVersionRef as SourceVersionRefV1 },
                controller.signal,
              );
              if (metadata.kind !== "metadata") throw new Error("CONTRACT_INVALID");
              return metadata.original;
            })();
      controller.signal.throwIfAborted();
      setInfo(value);
      if (value.previewKind === "download") return;
      const blob = materialOriginalRef
        ? await readMaterialOriginalBytes(
            materialOriginalRef.reference.entityId,
            materialOriginalRef.reference.versionId,
            controller.signal,
          )
        : await readSourceOriginalBytes({
            projectId: selector.projectId!,
            sourceId: sourceVersionRef!.reference.entityId,
            versionId: sourceVersionRef!.reference.versionId,
            signal: controller.signal,
          });
      controller.signal.throwIfAborted();
      if (value.previewKind === "pdf") {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        controller.signal.throwIfAborted();
        setPdfBytes(bytes);
      } else if (value.previewKind === "text") {
        const bytes = await blob.arrayBuffer();
        const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        controller.signal.throwIfAborted();
        setText(content);
      } else {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      }
    })().catch((cause) => {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : "READ_FAILED");
    });
    return () => {
      controller.abort();
      if (objectUrl !== undefined) URL.revokeObjectURL(objectUrl);
    };
  }, [
    selector.projectId,
    sourceVersionRef?.reference.entityId,
    sourceVersionRef?.reference.versionId,
    materialOriginalRef?.reference.entityId,
    materialOriginalRef?.reference.versionId,
  ]);
  const href = materialOriginalRef
    ? materialDocumentPath(
        materialOriginalRef.reference.entityId,
        materialOriginalRef.reference.versionId,
        { kind: "original" },
      )
    : selector.projectId === null || !sourceVersionRef
      ? undefined
      : `${sourceOriginalPath(selector.projectId, sourceVersionRef.reference.entityId, sourceVersionRef.reference.versionId)}?disposition=attachment`;
  return (
    <section aria-label="资料原件" className="original-view">
      {info === undefined ? (
        <p>{error === undefined ? "正在读取原件信息…" : "无法读取原件，请检查权限或稍后重试。"}</p>
      ) : (
        <>
          <div className="original-file-bar">
            <span>
              {info.originalFileName ?? info.sourceName} · {info.byteLength.toLocaleString()} 字节
            </span>
            <a href={href} download>
              下载原件
            </a>
          </div>
          {info.previewKind === "download" ? <p>此格式请下载原文件，使用本机软件打开。</p> : null}
          {error !== undefined ? (
            <p role="alert">无法预览原件，请下载原文件查看。</p>
          ) : info.previewKind === "text" && text !== undefined ? (
            <pre>{text}</pre>
          ) : info.previewKind === "image" && url !== undefined ? (
            <div>
              <div className="original-toolbar">
                <button
                  type="button"
                  disabled={imageZoom <= 0.5}
                  onClick={() => setImageZoom((v) => v - 0.25)}
                >
                  缩小
                </button>
                <button
                  type="button"
                  disabled={imageZoom >= 2}
                  onClick={() => setImageZoom((v) => v + 0.25)}
                >
                  放大
                </button>
              </div>
              <div className="original-pages">
                <img
                  src={url}
                  alt={info.sourceName}
                  style={{ width: `${imageZoom * 100}%`, maxWidth: "none" }}
                />
              </div>
            </div>
          ) : info.previewKind === "pdf" && pdfBytes !== undefined ? (
            <PdfOriginal bytes={pdfBytes} selectedPage={initialPage} highlight={highlight} />
          ) : null}
        </>
      )}
    </section>
  );
}
