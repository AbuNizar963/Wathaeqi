import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import {
  mountDocxEditor,
  type DocxEditorApi,
  type DocxSource,
  type MountOptions,
} from "@wathaeqi/open-docx-editor";
import { localizeWordEditorUi } from "./localizeWordEditorUi";
import "@wathaeqi/open-docx-editor/fonts.css";

type InternalWordEditorProps = {
  src?: DocxSource | null;
  fileName?: string;
  author?: string;
  readOnly?: boolean;
  className?: string;
  style?: React.CSSProperties;
  fitPageToViewport?: boolean;
  onChange?: () => void;
  onOpened?: MountOptions["onOpened"];
  onError?: MountOptions["onError"];
  onSave?: (bytes: Uint8Array, fileName: string) => boolean | Promise<boolean>;
};

/**
 * The Wathaeqi-owned integration boundary for the embedded Word-compatible
 * editor. It deliberately exposes the upstream API only through a ref so the
 * rest of the product does not depend on the editor implementation.
 */
const InternalWordEditor = forwardRef<
  DocxEditorApi | null,
  InternalWordEditorProps
>(function InternalWordEditor(
  {
    src,
    fileName,
    author,
    readOnly = false,
    className,
    style,
    fitPageToViewport = false,
    onChange,
    onOpened,
    onError,
    onSave,
  },
  forwardedRef
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<DocxEditorApi | null>(null);
  const documentGenerationRef = useRef(0);
  const changeGenerationRef = useRef(0);
  const callbacksRef = useRef({ onChange, onOpened, onError, onSave });
  callbacksRef.current = { onChange, onOpened, onError, onSave };

  useImperativeHandle(
    forwardedRef,
    () => editorRef.current as DocxEditorApi,
    []
  );

  useEffect(() => {
    if (!hostRef.current) return;

    const host = hostRef.current;
    const ribbonForWidth = () =>
      host.clientWidth < 760 ? "simple" : "classic";
    const editor = mountDocxEditor(host, {
      fileName,
      author,
      readOnly,
      toolbar: true,
      ribbon: ribbonForWidth(),
      drafts: false,
      // Load metric-compatible stand-ins from the local package stylesheet.
      // Keep runtime font loading self-hosted so document preview does not
      // depend on a third-party CDN or network. Embedded and installed fonts
      // take precedence; Arabic glyphs use the device's Arabic font fallback.
      fonts: { base: false, omf: false },
      onChange: () => {
        changeGenerationRef.current += 1;
        callbacksRef.current.onChange?.();
      },
      onOpened: (timings, openedFileName) => {
        documentGenerationRef.current += 1;
        if (fitPageToViewport) editor.setZoom("pageWidth");
        callbacksRef.current.onOpened?.(timings, openedFileName);
      },
      onError: error => callbacksRef.current.onError?.(error),
      onSave: (bytes, savedFileName) => {
        const documentGeneration = documentGenerationRef.current;
        const changeGeneration = changeGenerationRef.current;
        const save = callbacksRef.current.onSave;
        if (!save) return;

        void Promise.resolve()
          .then(() => save(bytes, savedFileName))
          .then(saved => {
            if (
              !saved ||
              documentGeneration !== documentGenerationRef.current ||
              changeGeneration !== changeGenerationRef.current ||
              editorRef.current?.fileName !== savedFileName
            ) {
              return;
            }
            editorRef.current?.markSaved();
          })
          .catch(error => callbacksRef.current.onError?.(error));
      },
    });
    editorRef.current = editor;
    const stopLocalization = localizeWordEditorUi(host);
    const syncRibbon = () => {
      const nextRibbon = ribbonForWidth();
      if (editor.ribbon !== nextRibbon) editor.setRibbon(nextRibbon);
    };
    const resizeObserver =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(syncRibbon)
        : null;
    resizeObserver?.observe(host);

    if (src == null) editor.newDocument();

    return () => {
      stopLocalization();
      resizeObserver?.disconnect();
      editor.destroy();
      editorRef.current = null;
    };
    // The editor is intentionally mounted once. Opening a different file is
    // performed by the imperative API to avoid destroying the editing session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (editorRef.current) editorRef.current.setReadOnly(readOnly);
  }, [readOnly]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || src == null) return;

    documentGenerationRef.current += 1;
    void editor
      .open(src, fileName)
      .catch(error => callbacksRef.current.onError?.(error));
  }, [src, fileName]);

  return <div ref={hostRef} className={className} style={style} />;
});

export default InternalWordEditor;
