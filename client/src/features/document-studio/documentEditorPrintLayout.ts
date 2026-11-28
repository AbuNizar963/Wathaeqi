export function showDocumentEditorPrintCopies(
  element: HTMLElement
): () => void {
  const copies = Array.from(
    element.querySelectorAll<HTMLElement>(".document-editor-print-copy")
  );
  const previous = copies.map(copy => ({
    display: copy.style.display,
  }));

  copies.forEach(copy => {
    copy.style.display = "block";
  });

  return () => {
    copies.forEach((copy, index) => {
      copy.style.display = previous[index]?.display ?? "";
    });
  };
}
