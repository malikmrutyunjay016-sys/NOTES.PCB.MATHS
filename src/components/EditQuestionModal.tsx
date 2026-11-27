import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  FileText,
  Upload,
  X,
} from 'lucide-react';
import { Question, Unit, getSectionForMarks } from '../types';
import { parseDataUrlToBytes, validatePdfBytes } from '../lib/pdfUtils';
import { LatexSymbolToolbar } from './LatexSymbolToolbar';

interface EditQuestionModalProps {
  isOpen: boolean;
  onClose: () => void;
  question: Question;
  units: Unit[];
  onUpdateQuestion: (updatedQuestion: Question) => Promise<void>;
}

const MARK_TIERS = [
  { value: 1, label: '1M', group: 'Group A' },
  { value: 2, label: '2M', group: 'Group B' },
  { value: 5, label: '5M', group: 'Group C' },
  { value: 8, label: '8M', group: 'Group D' },
] as const;

function normalizeMarkTier(marks?: number): number {
  const m = Number(marks);
  if (m <= 1) return 1;
  if (m <= 2) return 2;
  if (m <= 5) return 5;
  return 8;
}

export const EditQuestionModal: React.FC<EditQuestionModalProps> = ({
  isOpen,
  onClose,
  question,
  units,
  onUpdateQuestion,
}) => {
  const [selectedMarks, setSelectedMarks] = useState<number>(() => normalizeMarkTier(question.marks));
  const [selectedUnitId, setSelectedUnitId] = useState<string>(question.unitId || '');
  const [questionText, setQuestionText] = useState<string>(question.question || '');
  const [answerMode, setAnswerMode] = useState<'text' | 'pdf'>(
    question.pdfDataUrl ? 'pdf' : 'text'
  );
  const [answerText, setAnswerText] = useState<string>(question.answer || '');

  const [pdfDataUrl, setPdfDataUrl] = useState<string>(question.pdfDataUrl || '');
  const [pdfFileName, setPdfFileName] = useState<string>(question.pdfFileName || '');
  const [pdfSizeKb, setPdfSizeKb] = useState<number>(0);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const questionTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const answerTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  if (!isOpen) return null;

  const sortedUnits = [...units].sort((a, b) => a.unitNumber - b.unitNumber);

  const handlePdfUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    if (!isPdf) {
      setErrorMessage('Please select a valid PDF document (.pdf).');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setErrorMessage('PDF file exceeds 10MB limit. Please upload a smaller PDF file.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = (ev.target?.result as string) || '';
      const parsed = parseDataUrlToBytes(dataUrl, 'application/pdf');
      if (!parsed) {
        setErrorMessage('Could not decode the selected PDF file.');
        return;
      }
      const check = validatePdfBytes(parsed.bytes);
      if (!check.valid) {
        setErrorMessage(check.reason || 'The selected file is not a valid PDF.');
        return;
      }

      setPdfDataUrl(dataUrl);
      setPdfFileName(file.name);
      setPdfSizeKb(Math.max(1, Math.round(file.size / 1024)));
      setErrorMessage(null);
    };
    reader.onerror = () => {
      setErrorMessage('Failed to read the selected PDF file.');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedQuestion = questionText.trim();
    if (!trimmedQuestion) {
      setErrorMessage('Question title or statement cannot be empty.');
      return;
    }

    if (answerMode === 'pdf') {
      if (!pdfDataUrl || !pdfFileName) {
        setErrorMessage('Please select a PDF document or switch to Text / Model Answer.');
        return;
      }
    } else if (!answerText.trim()) {
      setErrorMessage('Model answer text cannot be empty.');
      return;
    }

    const calculatedSection = getSectionForMarks(selectedMarks);
    const keepingOriginalPdf =
      answerMode === 'pdf' && pdfDataUrl === (question.pdfDataUrl || '');

    const resolvedAnswer =
      answerMode === 'pdf'
        ? answerText.trim() && !answerText.startsWith('Uploaded official PDF')
          ? answerText.trim()
          : `Uploaded official PDF question paper/notes: ${pdfFileName}${
              pdfSizeKb > 0 ? ` (${pdfSizeKb} KB)` : ''
            }`
        : answerText.trim();

    const updatedQuestion: Question = {
      ...question,
      unitId: selectedUnitId,
      marks: selectedMarks,
      section: calculatedSection,
      question: trimmedQuestion,
      answer: resolvedAnswer,
      pdfDataUrl: answerMode === 'pdf' ? pdfDataUrl : undefined,
      pdfFileName: answerMode === 'pdf' ? pdfFileName : undefined,
      pdfChunkCount: keepingOriginalPdf ? question.pdfChunkCount : undefined,
      mimeType: answerMode === 'pdf' ? question.mimeType || 'application/pdf' : undefined,
      updatedAt: new Date().toISOString(),
    };

    try {
      setIsSaving(true);
      setErrorMessage(null);
      await onUpdateQuestion(updatedQuestion);
      onClose();
    } catch (err: any) {
      console.error('Error updating question:', err);
      setErrorMessage('Failed to update question: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        className="bg-stone-900 border border-stone-800 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl text-stone-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-800 bg-stone-900">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30">
              <Edit3 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-serif font-bold text-stone-100">
                Edit {selectedMarks}M Question
              </h2>
              <p className="text-xs text-stone-400">
                Update mark tier, unit assignment, question statement, or answer document
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 transition-colors disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-rose-400 hover:text-rose-200 font-bold ml-2"
              >
                ✕
              </button>
            </div>
          )}

          {/* Mark Tier + Syllabus Unit */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-mono text-stone-300 uppercase mb-1.5">
                Marks Tier
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {MARK_TIERS.map((tier) => {
                  const active = selectedMarks === tier.value;
                  return (
                    <button
                      key={tier.value}
                      type="button"
                      onClick={() => setSelectedMarks(tier.value)}
                      className={`py-2 px-2 rounded-lg text-xs font-mono font-bold border transition-colors ${
                        active
                          ? 'bg-amber-500 text-stone-950 border-amber-400'
                          : 'bg-stone-800 text-stone-300 border-stone-700 hover:border-stone-500'
                      }`}
                    >
                      {tier.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] font-mono text-stone-400 mt-1">
                Maps to {getSectionForMarks(selectedMarks)}
              </p>
            </div>

            <div>
              <label className="block text-xs font-mono text-stone-300 uppercase mb-1.5">
                Syllabus Unit
              </label>
              <select
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value)}
                className="w-full bg-stone-800 border border-stone-700 rounded-lg p-2.5 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              >
                <option value="">General / No Specific Unit</option>
                {sortedUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    Unit {u.unitNumber}: {u.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Question Text */}
          <div className="space-y-1.5">
            <label className="block text-xs font-mono text-stone-300 uppercase">
              Question Statement / Title
            </label>
            <LatexSymbolToolbar
              textareaRef={questionTextareaRef}
              value={questionText}
              onChange={setQuestionText}
            />
            <textarea
              ref={questionTextareaRef}
              rows={3}
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="Enter question title or exam question statement..."
              className="w-full bg-stone-800 border border-stone-700 rounded-lg p-3 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500 leading-relaxed"
            />
          </div>

          {/* Answer Format Selector */}
          <div className="space-y-3 bg-stone-950/40 p-4 rounded-xl border border-stone-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-mono uppercase text-stone-200 font-semibold">
                Answer Content Type
              </span>
              <div className="inline-flex p-1 rounded-lg bg-stone-800 border border-stone-700">
                <button
                  type="button"
                  onClick={() => setAnswerMode('pdf')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                    answerMode === 'pdf'
                      ? 'bg-amber-500 text-stone-950'
                      : 'text-stone-300 hover:text-stone-100'
                  }`}
                >
                  PDF Document
                </button>
                <button
                  type="button"
                  onClick={() => setAnswerMode('text')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                    answerMode === 'text'
                      ? 'bg-amber-500 text-stone-950'
                      : 'text-stone-300 hover:text-stone-100'
                  }`}
                >
                  Text / Model Answer
                </button>
              </div>
            </div>

            {answerMode === 'pdf' ? (
              <div className="space-y-2.5">
                {pdfFileName && (
                  <div className="p-2.5 rounded-lg bg-stone-900 border border-stone-700 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="text-stone-200 truncate">{pdfFileName}</span>
                    </div>
                    {pdfSizeKb > 0 && (
                      <span className="font-mono text-[10px] text-emerald-400 shrink-0">
                        {pdfSizeKb} KB (New)
                      </span>
                    )}
                  </div>
                )}

                <div className="border-2 border-dashed border-stone-700 hover:border-amber-500/60 rounded-xl p-4 text-center bg-stone-900/50 transition-colors">
                  <input
                    type="file"
                    id="edit-question-pdf-upload"
                    accept="application/pdf,.pdf"
                    onChange={handlePdfUpload}
                    className="hidden"
                  />
                  <label
                    htmlFor="edit-question-pdf-upload"
                    className="cursor-pointer flex flex-col items-center justify-center gap-1.5"
                  >
                    <Upload className="w-5 h-5 text-amber-400" />
                    <span className="text-xs font-semibold text-stone-200">
                      {pdfFileName ? 'Click to replace with another PDF' : 'Click to upload a PDF file'}
                    </span>
                    <span className="text-[10px] font-mono text-stone-400">
                      PDF documents only (max 10 MB)
                    </span>
                  </label>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-mono text-stone-400 uppercase">
                  Model Answer (Markdown &amp; LaTeX Supported)
                </label>
                <LatexSymbolToolbar
                  textareaRef={answerTextareaRef}
                  value={answerText}
                  onChange={setAnswerText}
                />
                <textarea
                  ref={answerTextareaRef}
                  rows={7}
                  value={answerText}
                  onChange={(e) => setAnswerText(e.target.value)}
                  placeholder="Enter detailed model answer..."
                  className="w-full bg-stone-900 border border-stone-700 rounded-lg p-3 text-xs font-mono text-stone-200 placeholder:text-stone-500 focus:outline-none focus:border-amber-500 leading-relaxed"
                />
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-stone-800">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow transition-all disabled:opacity-50 flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSaving ? 'Saving Changes...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
