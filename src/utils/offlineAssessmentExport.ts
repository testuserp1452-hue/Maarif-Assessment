import jsPDF from 'jspdf';
import JSZip from 'jszip';
import QRCode from 'qrcode';
import maarifLogo from '../images/maarif_logo.png';

interface Question {
  id: number;
  questionText: string;
  questionType?: string;
  options?: string[];
  questionMetadata?: any;
}

interface AssessmentMetadata {
  title: string;
  subject: string;
  grade: string;
  timeLimitMinutes: number;
  questionCount: number;
  assignmentId?: number | null;
}

interface StudentLike {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  firstName?: string;
  lastName?: string;
}

const stripHtml = (html: string): string => {
  const tmp = document.createElement('div');
  tmp.innerHTML = html || '';
  return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
};

const sanitize = (value: string): string =>
  value.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_');

const getStudentName = (student: StudentLike): string => {
  const first = student.first_name ?? student.firstName ?? '';
  const last = student.last_name ?? student.lastName ?? '';
  const full = `${first} ${last}`.trim();
  return full || student.username || `Student_${student.id}`;
};

const stableHash = (text: string): string => {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36).toUpperCase().slice(0, 8);
};

const buildAttemptCode = (
  studentId: number,
  metadata: AssessmentMetadata,
  questions: Question[]
): string => {
  const assignmentPart = metadata.assignmentId ? `A${metadata.assignmentId}` : 'ADRAFT';
  const questionSignature = questions.map(q => q.id).join('-');
  const digest = stableHash(`${assignmentPart}|S${studentId}|${metadata.title}|${questionSignature}`);
  return `${assignmentPart}-S${studentId}-Q${questions.length}-${digest}`;
};

const loadLogoAsBase64 = async (): Promise<string | null> => {
  try {
    const response = await fetch(maarifLogo);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};

const drawLabeledBox = (
  pdf: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string
) => {
  pdf.setDrawColor(80);
  pdf.rect(x, y, w, h);
  pdf.setFontSize(8);
  pdf.setTextColor(120);
  pdf.text(label, x + 1.5, y + 3.5);
  pdf.setTextColor(0);
};

const extractImageUrls = (html: string): string[] => {
  const urls: string[] = [];
  if (!html) return urls;

  try {
    const root = document.createElement('div');
    root.innerHTML = html;
    const imgNodes = Array.from(root.querySelectorAll('img'));
    imgNodes.forEach((img) => {
      const src = (img.getAttribute('src') || img.getAttribute('data-src') || '').trim();
      if (src && !urls.includes(src)) urls.push(src);
    });
  } catch {
    // Keep regex fallbacks below.
  }

  const patterns = [
    /<img[^>]+src=["']([^"']+)["']/gi,
    /<img[^>]+src=([^\s>]+)/gi,
    /<img[^>]+data-src=["']([^"']+)["']/gi,
    /!\[[^\]]*\]\(([^)]+)\)/gi
  ];
  patterns.forEach((pattern) => {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(html)) !== null) {
      const candidate = String(match[1] || '').replace(/["']/g, '').trim();
      if (candidate && !urls.includes(candidate)) {
        urls.push(candidate);
      }
    }
  });
  return urls;
};

const resolveImageUrl = (input: string): string => {
  if (input.startsWith('data:image/')) return input;
  if (input.startsWith('blob:')) return input;
  if (input.startsWith('http://') || input.startsWith('https://')) return input;
  if (input.startsWith('/api/uploads/')) return `${window.location.origin}${input}`;
  if (input.startsWith('/uploads/')) return `${window.location.origin}/api${input}`;
  if (input.includes('/uploads/')) {
    const idx = input.indexOf('/uploads/');
    const suffix = input.slice(idx);
    return `${window.location.origin}/api${suffix}`;
  }
  if (input.startsWith('/')) return `${window.location.origin}${input}`;
  return `${window.location.origin}/api/uploads/images/${input}`;
};

const fetchImageAsDataUrl = async (imageUrl: string): Promise<string | null> => {
  try {
    if (imageUrl.startsWith('data:image/')) {
      return imageUrl;
    }
    if (imageUrl.startsWith('blob:')) {
      const blobResp = await fetch(imageUrl);
      if (!blobResp.ok) return null;
      const blob = await blobResp.blob();
      return await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    }

    const token = localStorage.getItem('token');
    const headers: HeadersInit = { Accept: 'image/*' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const primary = resolveImageUrl(imageUrl);
    let response = await fetch(primary, { credentials: 'include', headers });
    if (!response.ok) {
      const fallbacks = [
        primary.replace('/uploads/', '/api/uploads/'),
        `${window.location.origin}${imageUrl.startsWith('/') ? imageUrl : `/${imageUrl}`}`,
        `${window.location.origin}/api/uploads/images/${imageUrl}`
      ];
      for (const fallback of fallbacks) {
        if (fallback === primary) continue;
        response = await fetch(fallback, { credentials: 'include', headers });
        if (response.ok) break;
      }
    }
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};

const normalizeDataUrlForPdf = async (dataUrl: string): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' } | null> => {
  try {
    // jsPDF support is most reliable with PNG/JPEG.
    if (dataUrl.startsWith('data:image/png')) return { dataUrl, format: 'PNG' };
    if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return { dataUrl, format: 'JPEG' };

    const converted = await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(null);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
    if (!converted) return null;
    return { dataUrl: converted, format: 'PNG' };
  } catch {
    return null;
  }
};

const buildQuestionMarkerPayload = (
  attemptCode: string,
  metadata: AssessmentMetadata,
  student: StudentLike,
  question: Question,
  questionNumber: number
) => JSON.stringify({
  kind: 'question-marker',
  attemptCode,
  assignmentId: metadata.assignmentId || null,
  studentId: student.id,
  questionId: question.id,
  questionNumber,
  questionType: question.questionType || null,
  expectedObjectiveCount:
    question.questionType === 'TrueFalse'
      ? 2
      : (question.questionType === 'MCQ' || question.questionType === 'MultipleSelect')
        ? 4
        : null,
  templateHints: {
    // offlineAssessmentExport uses jsPDF 'a4' with mm units:
    // - attempt QR at (pageWidth - margin - 28, 7)
    // - question marker QR at (margin + contentWidth - 10, y + 2)
    // - objective option bubble baseline ('O') at (margin + 4, y + 4.5)
    bubbleOffsetXmmFromMarker: -172, // (margin + 4) - (margin + contentWidth - 10) for a4, margin=12
    bubbleOffsetYmmFromMarker: 2.5, // (y + 4.5) - (y + 2)
    optionStepYmm: 7, // y += 7 in renderQuestionBlock()
    markerSizeMm: 8
  }
});

const renderQuestionBlock = async (
  pdf: jsPDF,
  question: Question,
  index: number,
  questionMarkerQr: string,
  margin: number,
  contentWidth: number,
  yStart: number,
  pageHeight: number
): Promise<number> => {
  let y = yStart;
  const pageBottom = pageHeight - margin;
  const type = question.questionType || 'MCQ';
  const qText = stripHtml(question.questionText || '');
  const imageUrls = extractImageUrls(question.questionText || '');
  const metadataImages = Array.isArray(question.questionMetadata?.images)
    ? question.questionMetadata.images
    : Array.isArray(question.questionMetadata?.imageUrls)
      ? question.questionMetadata.imageUrls
      : [];
  const allImageUrls = [...imageUrls];
  for (const url of metadataImages) {
    const value = String(url || '').trim();
    if (value && !allImageUrls.includes(value)) allImageUrls.push(value);
  }
  const options = Array.isArray(question.options) ? question.options : [];

  const ensureSpace = (required: number) => {
    if (y + required > pageBottom) {
      pdf.addPage();
      y = margin;
    }
  };

  ensureSpace(24);
  pdf.setDrawColor(220);
  pdf.roundedRect(margin, y, contentWidth, 20, 2, 2);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text(`Q${index + 1}`, margin + 3, y + 6);
  try {
    // Small machine marker for question-level mapping (not distracting to students).
    pdf.addImage(questionMarkerQr, 'PNG', margin + contentWidth - 10, y + 2, 8, 8);
  } catch {
    // Ignore marker rendering failures and continue.
  }

  const lines = pdf.splitTextToSize(qText || '-', contentWidth - 8);
  pdf.setFontSize(10);
  pdf.text(lines, margin + 3, y + 12);
  y += 24 + Math.max(0, (lines.length - 1) * 4);

  if (allImageUrls.length > 0) {
    for (const imageUrl of allImageUrls) {
      ensureSpace(34);
      const dataUrl = await fetchImageAsDataUrl(imageUrl);
      if (!dataUrl) continue;
      const normalized = await normalizeDataUrlForPdf(dataUrl);
      if (!normalized) continue;
      try {
        const img = await new Promise<HTMLImageElement | null>((resolve) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = () => resolve(null);
          image.src = normalized.dataUrl;
        });
        if (!img) continue;
        const maxWidth = contentWidth - 6;
        const maxHeight = 28;
        const ratio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
        const w = img.width * ratio;
        const h = img.height * ratio;
        ensureSpace(h + 4);
        pdf.addImage(normalized.dataUrl, normalized.format, margin + 3, y, w, h);
        y += h + 4;
      } catch {
        // Continue rendering if image draw fails.
      }
    }
  }

  if (type === 'MCQ' || type === 'TrueFalse' || type === 'MultipleSelect') {
    const renderOptions = options.length > 0 ? options : (type === 'TrueFalse' ? ['True', 'False'] : []);
    for (let i = 0; i < renderOptions.length; i++) {
      ensureSpace(8);
      const letter = String.fromCharCode(65 + i);
      pdf.setFontSize(10);
      pdf.text('O', margin + 4, y + 4.5);
      pdf.text(`${letter}. ${stripHtml(String(renderOptions[i]))}`, margin + 10, y + 4.5);
      y += 7;
    }
    ensureSpace(7);
    pdf.setFontSize(8);
    pdf.setTextColor(110);
    pdf.text(
      type === 'MultipleSelect'
        ? 'Mark all correct circles.'
        : 'Mark one correct circle.',
      margin + 3,
      y + 2
    );
    pdf.setTextColor(0);
    y += 7;
    return y + 2;
  }

  if (type === 'FillInBlank') {
    const blanks = question.questionMetadata?.blanks || [];
    const blankCount = Array.isArray(blanks) && blanks.length > 0 ? blanks.length : 1;
    for (let b = 0; b < blankCount; b++) {
      ensureSpace(10);
      const label = `B${b + 1}`;
      pdf.setFontSize(9);
      pdf.text(`${label}:`, margin + 3, y + 6);
      drawLabeledBox(pdf, margin + 10, y + 1, 46, 7, label);
      const blank = blanks[b];
      if (blank?.options?.length) {
        const optionText = blank.options.map((o: string, i: number) => `${String.fromCharCode(65 + i)}:${stripHtml(o)}`).join('  ');
        const wrapped = pdf.splitTextToSize(optionText, contentWidth - 60);
        pdf.setFontSize(8);
        pdf.text(wrapped, margin + 58, y + 5);
      }
      y += 10;
    }
    return y + 3;
  }

  if (type === 'Matching') {
    const leftItems = Array.isArray(question.questionMetadata?.leftItems) ? question.questionMetadata.leftItems : [];
    const rightItems = Array.isArray(question.questionMetadata?.rightItems) ? question.questionMetadata.rightItems : [];
    const count = Math.max(leftItems.length, rightItems.length);
    const rightLabels = rightItems.map((_: string, i: number) => String.fromCharCode(65 + i)).join(' ');
    ensureSpace(10);
    pdf.setFontSize(8);
    pdf.setTextColor(110);
    pdf.text(`Write matching label in boxes (A, B, C...).`, margin + 3, y + 4);
    pdf.setTextColor(0);
    y += 6;
    for (let i = 0; i < count; i++) {
      ensureSpace(10);
      const left = leftItems[i] ? `${i + 1}. ${stripHtml(String(leftItems[i]))}` : `${i + 1}.`;
      const right = rightItems[i] ? `${String.fromCharCode(65 + i)}. ${stripHtml(String(rightItems[i]))}` : '';
      const leftShort = left.length > 35 ? `${left.slice(0, 32)}...` : left;
      const rightShort = right.length > 28 ? `${right.slice(0, 25)}...` : right;
      pdf.setFontSize(9);
      pdf.text(leftShort, margin + 3, y + 5);
      drawLabeledBox(pdf, margin + 76, y + 1, 10, 7, `M${i + 1}`);
      pdf.text(rightShort, margin + 92, y + 5);
      y += 9;
    }
    ensureSpace(8);
    pdf.setFontSize(8);
    pdf.setTextColor(120);
    pdf.text(`Choices map: ${rightLabels}`, margin + 3, y + 3);
    pdf.setTextColor(0);
    return y + 6;
  }

  if (type === 'ShortAnswer' || type === 'Essay' || type === 'LongAnswer') {
    const boxHeight = type === 'ShortAnswer' ? 28 : 60;
    ensureSpace(boxHeight + 10);
    drawLabeledBox(pdf, margin + 3, y + 2, contentWidth - 6, boxHeight, '');
    y += boxHeight + 8;
    return y;
  }

  return y + 4;
};

const generateStudentPdf = async (
  questions: Question[],
  metadata: AssessmentMetadata,
  student: StudentLike,
  logoBase64: string | null
): Promise<ArrayBuffer> => {
  const pdf = new jsPDF('p', 'mm', 'a4');
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;

  const studentName = getStudentName(student);
  const attemptCode = buildAttemptCode(student.id, metadata, questions);
  const qrPayload = JSON.stringify({
    attemptCode,
    assignmentId: metadata.assignmentId || null,
    studentId: student.id,
    assessmentTitle: metadata.title,
    questionIds: questions.map(q => q.id)
  });
  const qrDataUrl = await QRCode.toDataURL(qrPayload, { margin: 1, width: 200 });

  pdf.setFillColor(250, 251, 255);
  pdf.rect(0, 0, pageWidth, 46, 'F');
  pdf.setDrawColor(220);
  pdf.line(0, 46, pageWidth, 46);

  if (logoBase64) {
    try {
      pdf.addImage(logoBase64, 'PNG', margin, 6, 20, 12);
    } catch {
      // No-op if logo cannot be drawn.
    }
  }
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.text(metadata.title, margin + 24, 12);
  pdf.setFontSize(9);
  pdf.setFont('helvetica', 'normal');
  pdf.text(`Subject: ${metadata.subject}`, margin + 24, 18);
  pdf.text(`Grade: ${metadata.grade}   Time: ${metadata.timeLimitMinutes} min`, margin + 24, 23);
  pdf.text(`Student: ${studentName}`, margin, 31);
  pdf.text(`Student ID: ${student.id}`, margin, 36);
  pdf.text(`Assessment Attempt ID: ${attemptCode}`, margin, 41);

  pdf.addImage(qrDataUrl, 'PNG', pageWidth - margin - 28, 7, 28, 28);
  pdf.setFontSize(7);
  pdf.text('Scan QR for attempt identification', pageWidth - margin - 28, 38);

  pdf.setFontSize(8);
  pdf.setTextColor(90);
  pdf.text(
    'Instructions: Use dark pen/pencil. Fill circles clearly for objective questions. Write only inside answer boxes for Short/Long answers.',
    margin,
    50
  );
  pdf.setTextColor(0);

  const questionQrMarkers: string[] = [];
  for (let i = 0; i < questions.length; i++) {
    const payload = buildQuestionMarkerPayload(attemptCode, metadata, student, questions[i], i + 1);
    const markerUrl = await QRCode.toDataURL(payload, {
      margin: 0,
      width: 64,
      errorCorrectionLevel: 'M'
    });
    questionQrMarkers.push(markerUrl);
  }

  let y = 56;
  for (let i = 0; i < questions.length; i++) {
    y = await renderQuestionBlock(pdf, questions[i], i, questionQrMarkers[i], margin, contentWidth, y, pageHeight);
  }

  const totalPages = pdf.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    pdf.setPage(page);
    pdf.setFontSize(8);
    pdf.setTextColor(110);
    pdf.text(`Attempt: ${attemptCode}`, margin, pageHeight - 6);
    pdf.text(`Page ${page}/${totalPages}`, pageWidth - margin, pageHeight - 6, { align: 'right' });
  }

  return pdf.output('arraybuffer');
};

export const exportOfflineAssessmentZip = async (
  questions: Question[],
  metadata: AssessmentMetadata,
  students: StudentLike[]
) => {
  if (!students.length) {
    throw new Error('Please select at least one student for offline export.');
  }

  const logoBase64 = await loadLogoAsBase64();
  const zip = new JSZip();
  const rootFolderName = `${sanitize(metadata.title || 'assessment')}_offline_papers`;
  const root = zip.folder(rootFolderName);

  if (!root) {
    throw new Error('Failed to create ZIP folder.');
  }

  for (const student of students) {
    const fileBuffer = await generateStudentPdf(questions, metadata, student, logoBase64);
    const displayName = sanitize(getStudentName(student));
    const fileName = `${displayName}_S${student.id}.pdf`;
    root.file(fileName, fileBuffer);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const a = document.createElement('a');
  const url = URL.createObjectURL(zipBlob);
  a.href = url;
  a.download = `${rootFolderName}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};
