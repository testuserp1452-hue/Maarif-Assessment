import React, { useMemo, useState } from 'react';
import { teacherDashboardAPI } from '../services/api';
import { FileText, Upload, Loader2 } from 'lucide-react';

type ParsedOfflineAssessment = {
  assessmentTitle: string;
  studentName: string | null;
  attemptId: string | null;
  questionIds: number[];
  questions: Array<{
    questionNumber: number;
    questionId?: number;
    questionType?: string;
    questionText?: string;
    options?: string[];
    questionMetadata?: any;
    studentAnswer?: any;
    isCorrect?: boolean | null;
    aiReason?: string | null;
  }>;
  debug?: {
    qrDecoded: boolean;
    usedQuestionIds: boolean;
    questionIdsCount: number;
    questionsCount: number;
    attemptedObjectiveCount?: number;
  };
  attemptedObjective?: Array<{ questionNumber: number; selectedOptions: string[]; isCorrect?: boolean | null }>;
};

const OfflineAssessmentsPage: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ParsedOfflineAssessment | null>(null);
  const [showDebug, setShowDebug] = useState(false);

  const fileName = useMemo(() => file?.name || '', [file]);

  const handleParse = async () => {
    setError(null);
    setResult(null);

    if (!file) {
      setError('Please choose a PDF file first.');
      return;
    }

    try {
      setParsing(true);
      const data = await teacherDashboardAPI.parseOfflineAssessmentPdf(file);
      setResult(data as ParsedOfflineAssessment);
    } catch (e: any) {
      console.error('Error parsing offline assessment:', e);
      setError(e?.response?.data?.error || 'Failed to parse offline assessment PDF.');
    } finally {
      setParsing(false);
    }
  };

  const renderRichText = (html: string) => {
    if (!html) return null;
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
      const root = doc.body.firstElementChild;
      if (!root) return html;

      const walk = (node: Node, keyPrefix: string): React.ReactNode[] => {
        const out: React.ReactNode[] = [];
        node.childNodes.forEach((child, idx) => {
          const key = `${keyPrefix}-${idx}`;
          if (child.nodeType === Node.TEXT_NODE) {
            const t = child.textContent || '';
            if (t.trim().length === 0) return;
            out.push(<React.Fragment key={key}>{t}</React.Fragment>);
            return;
          }

          if (child.nodeType !== Node.ELEMENT_NODE) return;
          const el = child as HTMLElement;
          const tag = el.tagName.toUpperCase();

          if (tag === 'BR') {
            out.push(<br key={key} />);
            return;
          }

          if (tag === 'IMG') {
            const src = el.getAttribute('src') || '';
            if (!src) return;
            out.push(
              <div key={key} className="mt-2">
                <img
                  src={src}
                  alt="question"
                  className="max-w-full h-auto rounded border border-gray-200"
                  width={500}
                  height={500}
                />
              </div>
            );
            return;
          }

          // For any other element, just render its children (keeps images as images).
          const children = walk(el, key);
          out.push(<React.Fragment key={key}>{children}</React.Fragment>);
        });
        return out;
      };

      return <div className="text-sm text-gray-700 whitespace-pre-wrap">{walk(root, 'rt')}</div>;
    } catch {
      // If parsing fails, show plain text.
      return html;
    }
  };

  return (
    <div className="bg-white rounded-lg shadow p-6">
      <div className="mb-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <FileText className="h-5 w-5 text-blue-600" />
            Offline Assessments
          </h2>
        </div>
        <p className="text-sm text-gray-600 mt-2">
          Upload a student attempt paper PDF. For now we parse and display identity + all questions (no grading yet).
        </p>
      </div>

      <div className="border border-gray-200 rounded-lg p-4">
        <div className="flex items-center gap-4 flex-wrap">
          <input
            type="file"
            accept="application/pdf"
            onChange={(e) => {
              const chosen = e.target.files?.[0] || null;
              setFile(chosen);
            }}
            className="block text-sm text-gray-700"
          />
          {fileName && <div className="text-sm text-gray-600">Selected: {fileName}</div>}
          <button
            type="button"
            onClick={handleParse}
            disabled={parsing || !file}
            className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium transition-colors disabled:opacity-50"
          >
            {parsing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
            Parse Paper
          </button>
        </div>

        {error && <div className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">{error}</div>}

            {result && (
          <div className="mt-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-3 border border-gray-200 rounded-lg">
                <div className="text-xs text-gray-500">Assessment Name</div>
                <div className="font-medium text-gray-900">{result.assessmentTitle}</div>
              </div>
              <div className="p-3 border border-gray-200 rounded-lg">
                <div className="text-xs text-gray-500">Student Name</div>
                <div className="font-medium text-gray-900">{result.studentName || 'Unknown'}</div>
              </div>
              <div className="p-3 border border-gray-200 rounded-lg">
                <div className="text-xs text-gray-500">Attempt ID</div>
                <div className="font-medium text-gray-900 font-mono text-sm">{result.attemptId || 'Unknown'}</div>
              </div>
            </div>

            {result.debug && (
              <div className="mt-3 text-xs text-gray-600">
                QR: {result.debug.qrDecoded ? 'decoded' : 'not decoded'} • QIDs: {result.debug.questionIdsCount} • Questions: {result.debug.questionsCount} • Attempted(obj): {result.debug.attemptedObjectiveCount ?? 0}
              </div>
            )}

                <div className="mt-2 flex items-center gap-2">
                  <input
                    id="debug"
                    type="checkbox"
                    checked={showDebug}
                    onChange={(e) => setShowDebug(e.target.checked)}
                  />
                  <label htmlFor="debug" className="text-sm text-gray-600 select-none">
                    Show debug details
                  </label>
                </div>

            <div className="mt-5">
              <h3 className="font-semibold text-gray-900 mb-3">Questions</h3>
              <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-2">
                {result.questions.length === 0 ? (
                  <div className="text-sm text-gray-600">No questions found in the PDF.</div>
                ) : (
                  result.questions.map((q) => (
                    <div key={q.questionNumber} className="border border-gray-200 rounded-lg p-3 bg-white">
                      <div className="flex items-center justify-between gap-3 mb-2">
                        <div className="text-sm font-semibold text-gray-900">Q{q.questionNumber}</div>
                        {(() => {
                          const attempted = result.attemptedObjective?.find(a => a.questionNumber === q.questionNumber);
                          const selected = attempted?.selectedOptions || [];
                          const isObj = q.questionType ? ['MCQ', 'TrueFalse', 'MultipleSelect'].includes(q.questionType) : false;
                          if (!isObj) return null;

                          if (selected.length > 0) {
                            const status =
                              attempted?.isCorrect === true
                                ? 'Correct'
                                : attempted?.isCorrect === false
                                  ? 'Incorrect'
                                  : null;

                            const statusClass =
                              status === 'Correct'
                                ? 'bg-green-50 text-green-700 border-green-200'
                                : status === 'Incorrect'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : 'bg-blue-50 text-blue-700 border-blue-200';

                            return (
                              <div className={`text-xs px-2 py-1 rounded-full border ${statusClass}`}>
                                Selected: {selected.join(', ')}
                                {status ? ` • ${status}` : ''}
                              </div>
                            );
                          }

                          if (attempted?.isCorrect === false) {
                            return <div className="text-xs px-2 py-1 rounded-full border bg-red-50 text-red-700 border-red-200">Incorrect</div>;
                          }

                          return <div className="text-xs text-gray-400">Selected: —</div>;
                        })()}
                      </div>
                      <div className="text-sm text-gray-700">
                        {renderRichText(q.questionText || '')}
                      </div>
                      {q.options && q.options.length > 0 && (
                        <div className="mt-2">
                          <div className="text-xs text-gray-500 mb-1">Options</div>
                          <div className="text-sm text-gray-700 space-y-1">
                            {q.options.map((opt, i) => (
                              <div key={i} className="flex items-start gap-2">
                                <span className="font-mono text-xs text-gray-500">{String.fromCharCode(65 + i)}.</span>
                                <span>{opt}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {showDebug && q.studentAnswer != null && (
                        <div className="mt-3">
                          <div className="text-xs text-gray-500 mb-1">OCR / Extracted</div>
                          <div className="text-sm text-gray-800 font-mono whitespace-pre-wrap break-words">
                            {typeof q.studentAnswer === 'string'
                              ? q.studentAnswer
                              : JSON.stringify(q.studentAnswer, null, 2)}
                          </div>
                        </div>
                      )}

                      {q.isCorrect != null && showDebug && (
                        <div className="mt-2">
                          <div
                            className={
                              q.isCorrect
                                ? 'text-xs px-2 py-1 rounded-full border bg-green-50 text-green-700 border-green-200 inline-block'
                                : 'text-xs px-2 py-1 rounded-full border bg-red-50 text-red-700 border-red-200 inline-block'
                            }
                          >
                            {q.isCorrect ? 'Graded: Correct' : 'Graded: Incorrect'}
                          </div>
                          {q.aiReason && (
                            <div className="mt-1 text-xs text-gray-600 whitespace-pre-wrap">{q.aiReason}</div>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default OfflineAssessmentsPage;

