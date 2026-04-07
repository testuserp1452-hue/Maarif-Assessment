import { flushSync } from 'react-dom';

type SetBool = (v: boolean) => void;

/**
 * Direct PDF download for Superintendent Reports tabs — same html2pdf.js flow as Students / Teachers pages.
 */
export async function downloadSuperintendentReportsPdf(
  rootEl: HTMLElement | null,
  filenamePrefix: string,
  setPdfMode: SetBool,
  setPdfExporting: SetBool
): Promise<void> {
  if (!rootEl) return;
  setPdfExporting(true);
  try {
    flushSync(() => setPdfMode(true));
    await new Promise<void>((r) => setTimeout(r, 600));
    rootEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    await new Promise<void>((r) => setTimeout(r, 500));
    window.dispatchEvent(new Event('resize'));
    await new Promise<void>((r) => setTimeout(r, 400));
    const html2pdf = (await import('html2pdf.js')).default;
    const filename = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.pdf`;
    // Keep this in sync with `.reports-pdf-root.reports-pdf-capture-active` width in `superintendent.css`.
    // A mismatched capture width causes html2canvas scaling artifacts (cropped charts / blank columns).
    const CAPTURE_WIDTH_PX = 700;
    await html2pdf()
      .set({
        margin: [8, 8, 8, 8],
        filename,
        pagebreak: {
          mode: ['css', 'legacy'],
          avoid: [
            '.reports-pdf-root .su-chart-card',
            '.reports-pdf-root .su-surface',
            '.reports-pdf-root .su-kpi'
          ]
        },
        image: { type: 'jpeg', quality: 0.92 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          logging: false,
          scrollX: 0,
          scrollY: 0,
          backgroundColor: '#ffffff',
          windowWidth: CAPTURE_WIDTH_PX,
          windowHeight: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
          onclone: (doc: Document) => {
            doc.querySelectorAll('[data-pdf-hide]').forEach((node) => {
              (node as HTMLElement).style.setProperty('display', 'none', 'important');
            });
            const root = doc.querySelector('.reports-pdf-root');
            if (root) {
              const r = root as HTMLElement;
              r.style.width = `${CAPTURE_WIDTH_PX}px`;
              r.style.maxWidth = `${CAPTURE_WIDTH_PX}px`;
              r.style.minWidth = `${CAPTURE_WIDTH_PX}px`;
              r.classList.add('reports-pdf-capture-active');
            }
          }
        },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      } as Record<string, unknown>)
      .from(rootEl)
      .save();
  } finally {
    setPdfMode(false);
    setPdfExporting(false);
  }
}
