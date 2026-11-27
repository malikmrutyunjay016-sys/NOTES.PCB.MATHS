import React, { useRef, useState } from 'react';
import { CheckCircle2, Edit3, X } from 'lucide-react';
import { Unit } from '../types';
import { LatexSymbolToolbar } from './LatexSymbolToolbar';

interface EditUnitModalProps {
  isOpen: boolean;
  onClose: () => void;
  unit: Unit;
  courseLabel?: string;
  onUpdateUnit: (updatedUnit: Unit) => Promise<void>;
}

const ROMAN_NUMERALS: Record<number, string> = {
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
  5: 'V',
  6: 'VI',
  7: 'VII',
  8: 'VIII',
  9: 'IX',
  10: 'X',
};

export const EditUnitModal: React.FC<EditUnitModalProps> = ({
  isOpen,
  onClose,
  unit,
  courseLabel,
  onUpdateUnit,
}) => {
  const [unitNumber, setUnitNumber] = useState<string>(String(unit.unitNumber || 1));
  const [title, setTitle] = useState<string>(unit.title || '');
  const [topics, setTopics] = useState<string>(unit.topics || '');
  const [summary, setSummary] = useState<string>(unit.summary || '');
  const [notes, setNotes] = useState<string>(unit.notes || '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const notesTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  if (!isOpen) return null;

  const parsedNum = Math.max(1, Math.trunc(Number(unitNumber) || 1));
  const romanPreview = ROMAN_NUMERALS[parsedNum] || String(parsedNum);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMessage('Unit title cannot be empty.');
      return;
    }

    const numericUnit = Math.trunc(Number(unitNumber));
    if (!Number.isFinite(numericUnit) || numericUnit < 1 || numericUnit > 99) {
      setErrorMessage('Unit number must be a whole number between 1 and 99.');
      return;
    }

    const updatedUnit: Unit = {
      ...unit,
      unitNumber: numericUnit,
      title: trimmedTitle.slice(0, 200),
      topics: topics.trim().slice(0, 5000),
      summary: summary.trim().slice(0, 5000),
      notes: notes.slice(0, 100000),
      updatedAt: new Date().toISOString(),
    };

    try {
      setIsSaving(true);
      setErrorMessage(null);
      await onUpdateUnit(updatedUnit);
      onClose();
    } catch (err: any) {
      console.error('Error updating unit:', err);
      setErrorMessage('Failed to save unit changes: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-stone-950/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        className="bg-stone-900 border border-stone-800 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl text-stone-100 overflow-hidden"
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
                Edit Syllabus Unit {romanPreview}
              </h2>
              <p className="text-xs text-stone-400">
                {courseLabel
                  ? `Update unit details, topics, and study notes for ${courseLabel}`
                  : 'Update unit number, title, syllabus topics, and study notes'}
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

        {/* Form Body */}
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

          {/* Unit Number & Title */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-mono text-stone-300 uppercase mb-1.5">
                Unit No. *
              </label>
              <input
                type="number"
                min={1}
                max={99}
                step={1}
                required
                value={unitNumber}
                onChange={(e) => setUnitNumber(e.target.value)}
                className="w-full bg-stone-800 border border-stone-700 rounded-lg p-2.5 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500"
              />
              <p className="text-[10px] font-mono text-stone-400 mt-1">
                Displays as Unit {romanPreview}
              </p>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-mono text-stone-300 uppercase mb-1.5">
                Unit Title *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Unit I: Foundations of Thermodynamics"
                className="w-full bg-stone-800 border border-stone-700 rounded-lg p-2.5 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Syllabus Topics */}
          <div>
            <label className="block text-xs font-mono text-stone-300 uppercase mb-1.5">
              Syllabus Scope / Topics
            </label>
            <textarea
              rows={3}
              maxLength={5000}
              value={topics}
              onChange={(e) => setTopics(e.target.value)}
              placeholder="Comma or line separated syllabus topics covered in this unit..."
              className="w-full bg-stone-800 border border-stone-700 rounded-lg p-3 text-xs font-mono text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500 leading-relaxed"
            />
          </div>

          {/* Summary */}
          <div>
            <label className="block text-xs font-mono text-stone-300 uppercase mb-1.5">
              Unit Summary
            </label>
            <textarea
              rows={2}
              maxLength={5000}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Short overview of this unit..."
              className="w-full bg-stone-800 border border-stone-700 rounded-lg p-3 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500 leading-relaxed"
            />
          </div>

          {/* Study Notes */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-mono text-stone-300 uppercase">
                Unit Study Notes (Markdown &amp; LaTeX)
              </label>
              <span className="text-[10px] font-mono text-stone-400">
                {notes.length.toLocaleString()} / 100,000 chars
              </span>
            </div>
            <LatexSymbolToolbar
              textareaRef={notesTextareaRef}
              value={notes}
              onChange={setNotes}
            />
            <textarea
              ref={notesTextareaRef}
              rows={8}
              maxLength={100000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="# Unit Title&#10;&#10;Write detailed unit notes in Markdown or LaTeX..."
              className="w-full bg-stone-800 border border-stone-700 rounded-lg p-3 text-xs font-mono text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500 leading-relaxed"
            />
          </div>

          {/* Footer Actions */}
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
              <span>{isSaving ? 'Saving Unit...' : 'Save Unit Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
