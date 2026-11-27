import React, { useState, useEffect } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  BookOpen,
  Layers,
  BookMarked,
  Download,
  Settings,
  Plus,
  Sparkles,
  Sliders,
  ShieldCheck,
  GraduationCap,
  FileText,
  AlertCircle,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Trash2,
  ArrowLeft,
  Users,
  Edit3,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import {
  auth,
  db,
  sendEmailVerification,
  isQuotaExceededError,
  FIRESTORE_QUOTA_UPGRADE_URL,
  FIRESTORE_PRICING_URL,
} from './lib/firebase';
import {
  subscribeCourses,
  subscribeUnits,
  subscribeBooks,
  subscribeQuestions,
  subscribeWordNotes,
  createOrUpdateCourse,
  deleteCourse,
  createOrUpdateUnit,
  deleteUnit,
  createBook,
  deleteBook,
  createQuestion,
  updateQuestion,
  deleteQuestion,
  saveWordNote,
  deleteWordNote,
  subscribeCourseStats,
  recordQualifiedCourseVisitor,
  ADMIN_EMAIL,
  ADMIN_ID_EMAIL,
  ADMIN_LOGIN_ID,
} from './lib/dataService';
import {
  MIN_QUALIFIED_DWELL_SECONDS,
  getOrCreateVisitorId,
  getCourseDwellSeconds,
  incrementCourseDwellSecond,
  hasCourseVisitorQualified,
  markCourseVisitorQualifiedLocally,
} from './lib/visitorTracking';
import { Course, Unit, Book, Question, WordNoteDocument, getSectionForMarks } from './types';
import { Header } from './components/Header';
import { UnitNotesView } from './components/UnitNotesView';
import { ReferenceLibraryView } from './components/ReferenceLibraryView';
import { WordNotesTabView } from './components/WordNotesTabView';
import { BookManagerModal } from './components/BookManagerModal';
import { CourseEditorModal } from './components/CourseEditorModal';
import { AddQuestionModal } from './components/AddQuestionModal';
import { EditQuestionModal } from './components/EditQuestionModal';
import { EditUnitModal } from './components/EditUnitModal';
import { MobileFooterNav } from './components/MobileFooterNav';
import { MarkdownView } from './components/MarkdownView';
import { AnswerDocumentViewer } from './components/AnswerDocumentViewer';
import { LatexText } from './components/LatexText';
import { HomePage } from './components/HomePage';
import { PracticalQuestionsView } from './components/PracticalQuestionsView';
import { ExtractedPracticalQuestion } from './lib/practicalExtraction';
import { AdminAuthModal } from './components/AdminAuthModal';

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [studentPreview, setStudentPreview] = useState<boolean>(false);

  // App Data State (Initialized empty — no default courses, units, books, or questions)
  const [courses, setCourses] = useState<Course[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [wordNotes, setWordNotes] = useState<WordNoteDocument[]>([]);
  const [courseVisitorCounts, setCourseVisitorCounts] = useState<Record<string, number>>({});

  // Selected Active Course & Unit (starts null so user lands on Home Page)
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [selectedUnit, setSelectedUnit] = useState<Unit | null>(null);
  const [coursesLoaded, setCoursesLoaded] = useState<boolean>(false);

  // Active View Tab: 'units' | 'practical_questions' | 'library' | 'notes' | 'course_settings' | '1M' | '2M' | '5M' | '8M'
  const [activeTab, setActiveTab] = useState<'units' | 'practical_questions' | 'library' | 'notes' | 'course_settings' | '1M' | '2M' | '5M' | '8M'>('units');

  // Modals
  const [isBookManagerOpen, setIsBookManagerOpen] = useState(false);
  const [isCourseEditorOpen, setIsCourseEditorOpen] = useState(false);
  const [courseToEdit, setCourseToEdit] = useState<Course | null>(null);
  const [isAddQuestionOpen, setIsAddQuestionOpen] = useState(false);
  const [addQuestionDefaultUnitId, setAddQuestionDefaultUnitId] = useState<string | undefined>(undefined);
  const [addQuestionDefaultMarks, setAddQuestionDefaultMarks] = useState<number | undefined>(undefined);
  const [expandedMarksQuestions, setExpandedMarksQuestions] = useState<Record<string, boolean>>({});
  const [questionToEdit, setQuestionToEdit] = useState<Question | null>(null);
  const [questionToDelete, setQuestionToDelete] = useState<Question | null>(null);
  const [isDeletingQuestion, setIsDeletingQuestion] = useState<boolean>(false);
  const [unitToEdit, setUnitToEdit] = useState<Unit | null>(null);
  const [unitToDelete, setUnitToDelete] = useState<Unit | null>(null);
  const [isDeletingUnit, setIsDeletingUnit] = useState<boolean>(false);
  const [isAdminAuthModalOpen, setIsAdminAuthModalOpen] = useState<boolean>(false);
  const [isAdminDocVerified, setIsAdminDocVerified] = useState<boolean>(false);
  const [verificationBannerNotice, setVerificationBannerNotice] = useState<string | null>(null);

  // Notification for Firestore quota state
  const [firestoreQuotaExceeded, setFirestoreQuotaExceeded] = useState<boolean>(false);
  const [dismissedQuotaBanner, setDismissedQuotaBanner] = useState<boolean>(false);

  // Determine admin privileges strictly from verified admin email or /admins/{uid} record
  const isVerifiedAdmin = Boolean(
    currentUser &&
      ((currentUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
        currentUser.emailVerified) ||
        isAdminDocVerified)
  );
  const needsAdminEmailVerification = Boolean(
    currentUser &&
      currentUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
      !currentUser.emailVerified &&
      !isAdminDocVerified
  );
  const isAdmin = isVerifiedAdmin && !studentPreview;
  const resolvedUserName =
    currentUser?.email?.toLowerCase() === ADMIN_ID_EMAIL.toLowerCase()
      ? ADMIN_LOGIN_ID
      : currentUser?.displayName || (currentUser?.email ? currentUser.email.split('@')[0] : null);

  // Auth Listener
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setCurrentUser(user);
      setVerificationBannerNotice(null);

      if (user) {
        let adminDocExists = false;
        try {
          const adminSnap = await getDoc(doc(db, 'admins', user.uid));
          adminDocExists = adminSnap.exists();
        } catch {
          adminDocExists = false;
        }
        if (!active) return;
        setIsAdminDocVerified(adminDocExists);

        if (
          (user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() && user.emailVerified) ||
          adminDocExists
        ) {
          setStudentPreview(false);
        }
      } else {
        setIsAdminDocVerified(false);
        setStudentPreview(false);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Firestore Real-Time Subscriptions
  useEffect(() => {
    const handleSubscriptionError = (label: string) => (err: any) => {
      if (isQuotaExceededError(err)) {
        setFirestoreQuotaExceeded(true);
      } else {
        console.log(`${label} listener status:`, err?.message);
      }
    };

    const unsubCourses = subscribeCourses(
      (firestoreCourses) => {
        setCoursesLoaded(true);
        if (firestoreCourses.length > 0 || auth.currentUser) {
          setCourses(firestoreCourses);
          setSelectedCourse((prev) => {
            if (!prev) return null;
            return firestoreCourses.find((c) => c.id === prev.id) || null;
          });
        }
      },
      (err) => {
        setCoursesLoaded(true);
        handleSubscriptionError('Courses')(err);
      }
    );

    const unsubUnits = subscribeUnits(
      (firestoreUnits) => {
        if (firestoreUnits.length > 0 || auth.currentUser) {
          setUnits(firestoreUnits);
        }
      },
      handleSubscriptionError('Units')
    );

    const unsubBooks = subscribeBooks(
      (firestoreBooks) => {
        if (firestoreBooks.length > 0 || auth.currentUser) {
          setBooks(firestoreBooks);
        }
      },
      handleSubscriptionError('Books')
    );

    const unsubQuestions = subscribeQuestions(
      (firestoreQuestions) => {
        if (firestoreQuestions.length > 0 || auth.currentUser) {
          setQuestions(firestoreQuestions);
        }
      },
      handleSubscriptionError('Questions')
    );

    const unsubWordNotes = subscribeWordNotes(
      (firestoreWordNotes) => {
        if (firestoreWordNotes.length > 0 || auth.currentUser) {
          setWordNotes(firestoreWordNotes);
        }
      },
      handleSubscriptionError('WordNotes')
    );

    const unsubCourseStats = subscribeCourseStats(
      (statsMap) => {
        setCourseVisitorCounts(statsMap);
      },
      handleSubscriptionError('CourseStats')
    );

    return () => {
      unsubCourses();
      unsubUnits();
      unsubBooks();
      unsubQuestions();
      unsubWordNotes();
      unsubCourseStats();
    };
  }, []);

  // Track active 30-second dwell time per unique visitor per course
  useEffect(() => {
    if (!selectedCourse?.id) return;
    const courseId = selectedCourse.id;
    const visitorId = getOrCreateVisitorId();
    let cancelled = false;
    let inFlight = false;
    let lastAttemptMs = 0;

    const tryRecordQualification = async (secondsSpent: number) => {
      if (cancelled || inFlight) return;
      if (hasCourseVisitorQualified(visitorId, courseId)) return;
      if (secondsSpent < MIN_QUALIFIED_DWELL_SECONDS) return;

      const now = Date.now();
      if (now - lastAttemptMs < 30000) return;
      lastAttemptMs = now;

      inFlight = true;
      try {
        const outcome = await recordQualifiedCourseVisitor(courseId, visitorId, secondsSpent);
        if (cancelled) return;
        if (outcome === 'recorded' || outcome === 'already_counted') {
          markCourseVisitorQualifiedLocally(visitorId, courseId);
        } else if (outcome === 'quota_exceeded') {
          setFirestoreQuotaExceeded(true);
        }
      } catch (err) {
        console.warn('Course visitor stat notice:', err);
      } finally {
        inFlight = false;
      }
    };

    const initialSeconds = getCourseDwellSeconds(visitorId, courseId);
    if (initialSeconds >= MIN_QUALIFIED_DWELL_SECONDS) {
      void tryRecordQualification(initialSeconds);
    }

    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (hasCourseVisitorQualified(visitorId, courseId)) return;
      const updatedSeconds = incrementCourseDwellSecond(visitorId, courseId);
      if (updatedSeconds >= MIN_QUALIFIED_DWELL_SECONDS) {
        void tryRecordQualification(updatedSeconds);
      }
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [selectedCourse?.id]);

  const totalQualifiedVisitors = courses.reduce(
    (sum, course) => sum + (courseVisitorCounts[course.id] || 0),
    0
  );

  // Filter units, books, questions, and wordNotes for current course
  const currentUnits = selectedCourse
    ? units.filter((u) => u.courseId === selectedCourse.id)
    : [];

  const currentBooks = selectedCourse
    ? books.filter((b) => b.courseId === selectedCourse.id || !b.courseId)
    : books;

  const currentQuestions = selectedCourse
    ? questions.filter((q) => q.courseId === selectedCourse.id)
    : questions;

  const currentWordNotes = selectedCourse
    ? wordNotes.filter((n) => n.courseId === selectedCourse.id || n.courseId === 'general')
    : wordNotes;

  const isPracticalCourse = selectedCourse?.paperType === 'practical';

  const handleSelectCourse = (course: Course) => {
    setSelectedCourse(course);
    setSelectedUnit(null);
    setActiveTab(course.paperType === 'practical' ? 'practical_questions' : 'units');
  };

  const getQuestionsByMarkTab = (tab: '1M' | '2M' | '5M' | '8M') => {
    const targetSectionMap: Record<'1M' | '2M' | '5M' | '8M', string> = {
      '1M': 'Group A',
      '2M': 'Group B',
      '5M': 'Group C',
      '8M': 'Group D',
    };
    const targetSection = targetSectionMap[tab];
    const unitTitleById = new Map<string, string>();
    currentUnits.forEach((u) => {
      unitTitleById.set(u.id, (u.title || '').trim());
    });

    return currentQuestions
      .filter((q) => {
        const sec = getSectionForMarks(q.marks);
        return sec === targetSection || q.section === targetSection;
      })
      .slice()
      .sort((a, b) => {
        const unitTitleA = a.unitId ? unitTitleById.get(a.unitId) || '' : '';
        const unitTitleB = b.unitId ? unitTitleById.get(b.unitId) || '' : '';

        if (unitTitleA && !unitTitleB) return -1;
        if (!unitTitleA && unitTitleB) return 1;

        const unitCmp = unitTitleA.localeCompare(unitTitleB, undefined, {
          sensitivity: 'base',
        });
        if (unitCmp !== 0) return unitCmp;

        const labelA = (a.pdfFileName || a.question || '').trim();
        const labelB = (b.pdfFileName || b.question || '').trim();
        return labelA.localeCompare(labelB, undefined, {
          sensitivity: 'base',
        });
      });
  };

  const questions1M = getQuestionsByMarkTab('1M');
  const questions2M = getQuestionsByMarkTab('2M');
  const questions5M = getQuestionsByMarkTab('5M');
  const questions8M = getQuestionsByMarkTab('8M');

  // Handlers for Course Management
  const handleSaveCourse = async (
    courseData: Course,
    initialUnits?: Array<Omit<Unit, 'id' | 'createdAt'>>,
    initialPracticalQuestions?: ExtractedPracticalQuestion[]
  ) => {
    // 1. Optimistic local update so UI reflects the new course immediately
    const finalizedCourse: Course = {
      ...courseData,
      createdBy: currentUser?.uid || courseData.createdBy || 'admin-creator',
    };

    setCourses((prev) => {
      const idx = prev.findIndex((c) => c.id === finalizedCourse.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = finalizedCourse;
        return next;
      }
      return [finalizedCourse, ...prev];
    });
    setSelectedCourse(finalizedCourse);
    setActiveTab(finalizedCourse.paperType === 'practical' ? 'practical_questions' : 'units');

    // If units were parsed (Theory paper), update locally & persist
    if (initialUnits && initialUnits.length > 0) {
      const nowTs = Date.now().toString(36);
      const createdUnits: Unit[] = initialUnits.map((u, idx) => ({
        id: `unit-${finalizedCourse.id}-${u.unitNumber}-${idx}-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
        ...u,
        createdBy: currentUser?.uid || 'admin-creator',
        createdAt: new Date().toISOString(),
      }));
      setUnits((prev) => [...prev, ...createdUnits]);

      if (currentUser) {
        for (const unitObj of createdUnits) {
          try {
            await createOrUpdateUnit(unitObj);
          } catch (err) {
            console.warn('Firestore unit write notice:', err);
          }
        }
      }
    }

    // If practical questions were extracted during creation, create and persist them
    if (initialPracticalQuestions && initialPracticalQuestions.length > 0) {
      const authorId = currentUser?.uid || 'guest-admin';
      const authorName = resolvedUserName || 'Course Admin';
      const nowMs = Date.now();
      const createdQuestions: Question[] = initialPracticalQuestions.map((item, idx) => ({
        id: `q-${nowMs.toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        courseId: finalizedCourse.id,
        unitId: '',
        questionNumber: item.questionNumber || idx + 1,
        question: item.question.trim(),
        answer: (item.answer || '').trim(),
        marks: 0,
        section: 'Practical',
        isAnswered: Boolean(item.answer && item.answer.trim()),
        askedBy: authorId,
        askedByName: authorName,
        answeredBy: authorName,
        createdAt: new Date(nowMs + idx).toISOString(),
      }));

      setQuestions((prev) => [...createdQuestions, ...prev]);

      if (currentUser) {
        for (const qObj of createdQuestions) {
          try {
            await createQuestion(qObj);
          } catch (err) {
            console.warn('Firestore practical question write notice:', err);
          }
        }
      }
    }

    // 2. Persist to Firestore if user is logged in
    if (currentUser) {
      try {
        await createOrUpdateCourse(finalizedCourse);
      } catch (err) {
        console.warn('Firestore course write notice:', err);
      }
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    if (!isAdmin) return;
    setCourses((prev) => prev.filter((c) => c.id !== courseId));
    setSelectedCourse((prev) => (prev?.id === courseId ? courses.find((c) => c.id !== courseId) || null : prev));
    if (currentUser) {
      try {
        await deleteCourse(courseId);
      } catch (err) {
        console.warn('Firestore delete notice:', err);
      }
    }
  };

  // Handlers for Book Management
  const handleUploadBook = async (bookData: Omit<Book, 'id' | 'createdAt'>) => {
    const bookId = `book-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const newBook: Book = {
      id: bookId,
      ...bookData,
      createdBy: currentUser?.uid || bookData.createdBy || 'admin-creator',
      createdAt: new Date().toISOString(),
    };
    setBooks((prev) => [newBook, ...prev]);

    if (currentUser) {
      try {
        await createBook(newBook);
      } catch (err) {
        console.warn('Firestore book write notice:', err);
      }
    }
  };

  const handleDeleteBook = async (bookId: string) => {
    if (!isAdmin) return;
    setBooks((prev) => prev.filter((b) => b.id !== bookId));
    if (currentUser) {
      try {
        await deleteBook(bookId);
      } catch (err) {
        console.warn('Firestore book delete notice:', err);
      }
    }
  };

  // Handlers for Question Management
  const handleSaveQuestion = async (qData: Omit<Question, 'id' | 'createdAt'>) => {
    const qId = `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const newQ: Question = {
      id: qId,
      ...qData,
      askedBy: currentUser?.uid || qData.askedBy || 'user-student',
      createdAt: new Date().toISOString(),
    };
    setQuestions((prev) => [newQ, ...prev]);

    if (currentUser) {
      try {
        await createQuestion(newQ);
      } catch (err) {
        console.warn('Firestore question write notice:', err);
      }
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    if (!isAdmin) return;
    setQuestions((prev) => prev.filter((q) => q.id !== questionId));
    if (currentUser) {
      try {
        await deleteQuestion(questionId);
      } catch (err) {
        console.warn('Firestore question delete notice:', err);
      }
    }
  };

  const handleUpdateQuestion = async (updatedQ: Question) => {
    if (!isAdmin) return;
    setQuestions((prev) => prev.map((q) => (q.id === updatedQ.id ? updatedQ : q)));
    if (currentUser) {
      try {
        await updateQuestion(updatedQ);
      } catch (err) {
        console.warn('Firestore question update notice:', err);
      }
    }
  };

  // Handlers for Word Notes (Admin MS Word -> Auto-PDF for Users)
  const handleSaveWordNote = async (noteDoc: WordNoteDocument) => {
    setWordNotes((prev) => {
      const idx = prev.findIndex((n) => n.id === noteDoc.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = noteDoc;
        return next;
      }
      return [noteDoc, ...prev];
    });

    if (currentUser) {
      try {
        await saveWordNote(noteDoc);
      } catch (err) {
        console.warn('Firestore word_note write notice:', err);
      }
    }
  };

  const handleDeleteWordNote = async (noteId: string) => {
    if (!isAdmin) return;
    setWordNotes((prev) => prev.filter((n) => n.id !== noteId));
    if (currentUser) {
      try {
        await deleteWordNote(noteId);
      } catch (err) {
        console.warn('Firestore word_note delete notice:', err);
      }
    }
  };

  // Handler for Unit Note Updates (Admin Only)
  const handleUpdateUnitNotes = async (unitId: string, newNotes: string) => {
    if (!isAdmin) return;
    setUnits((prev) =>
      prev.map((u) => (u.id === unitId ? { ...u, notes: newNotes, updatedAt: new Date().toISOString() } : u))
    );

    const targetUnit = units.find((u) => u.id === unitId);
    if (targetUnit && currentUser) {
      try {
        await createOrUpdateUnit({
          ...targetUnit,
          notes: newNotes,
          updatedAt: new Date().toISOString(),
        });
      } catch (err) {
        console.warn('Firestore update unit note notice:', err);
      }
    }
  };

  // Handler for Editing a Unit (Admin Only)
  const handleUpdateUnit = async (updatedUnit: Unit) => {
    if (!isAdmin) return;
    setUnits((prev) =>
      prev
        .map((u) => (u.id === updatedUnit.id ? updatedUnit : u))
        .sort((a, b) => a.unitNumber - b.unitNumber)
    );
    setSelectedUnit((prev) => (prev?.id === updatedUnit.id ? updatedUnit : prev));

    if (currentUser) {
      await createOrUpdateUnit(updatedUnit);
    }
  };

  // Handler for Removing a Unit from a Course/Paper (Admin Only)
  const handleDeleteUnit = async (unitId: string) => {
    if (!isAdmin) return;
    const remainingCourseUnits = units
      .filter((u) => u.id !== unitId && (!selectedCourse || u.courseId === selectedCourse.id))
      .sort((a, b) => a.unitNumber - b.unitNumber);

    setUnits((prev) => prev.filter((u) => u.id !== unitId));
    setSelectedUnit((prev) => (prev?.id === unitId ? remainingCourseUnits[0] || null : prev));

    if (currentUser) {
      try {
        await deleteUnit(unitId);
      } catch (err) {
        console.warn('Firestore unit delete notice:', err);
      }
    }
  };


  return (
    <div className="min-h-screen bg-stone-100/70 text-stone-900 flex flex-col font-sans">
      {/* Top Navigation */}
      <Header
        courses={courses}
        selectedCourse={selectedCourse}
        onSelectCourse={handleSelectCourse}
        onGoHome={() => {
          setSelectedCourse(null);
          setSelectedUnit(null);
          setActiveTab('units');
        }}
        currentUser={currentUser}
        isAdmin={isAdmin}
        canToggleAdmin={isVerifiedAdmin}
        onToggleDemoAdmin={() => {
          if (isVerifiedAdmin) {
            setStudentPreview((prev) => !prev);
          }
        }}
        onOpenAdminLogin={() => setIsAdminAuthModalOpen(true)}
        onOpenNewCourse={() => {
          setCourseToEdit(null);
          setIsCourseEditorOpen(true);
        }}
        onOpenBookManager={() => setIsBookManagerOpen(true)}
      />

      {/* Admin Email Verification Notice Banner (when signed in via Email/Password before verifying email) */}
      {needsAdminEmailVerification && currentUser && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2.5 text-xs text-amber-950">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>Verify Admin Email Required:</strong> Signed in as{' '}
                <span className="font-mono font-semibold">{currentUser.email}</span>. Verify your email address (or sign in via Google) to unlock Firestore admin saves.
                {verificationBannerNotice && (
                  <span className="ml-2 font-semibold text-emerald-800">{verificationBannerNotice}</span>
                )}
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await sendEmailVerification(currentUser);
                    setVerificationBannerNotice('Verification email sent!');
                  } catch (err: any) {
                    setVerificationBannerNotice(err?.message || 'Could not send email.');
                  }
                }}
                className="font-semibold text-amber-900 underline hover:text-amber-950"
              >
                Resend Verification Email
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await currentUser.reload();
                    await currentUser.getIdToken(true);
                    if (auth.currentUser?.emailVerified) {
                      setVerificationBannerNotice(null);
                      setStudentPreview(false);
                      // Trigger re-render while keeping the genuine Firebase User instance
                      setCurrentUser(auth.currentUser);
                    } else {
                      setVerificationBannerNotice('Not verified yet—check your inbox and click the verification link.');
                    }
                  } catch (err: any) {
                    setVerificationBannerNotice(err?.message || 'Could not refresh status.');
                  }
                }}
                className="font-semibold text-stone-800 underline hover:text-stone-950"
              >
                Refresh Status
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Firestore Daily Read Quota Notice Banner */}
      {firestoreQuotaExceeded && !dismissedQuotaBanner && (
        <div className="bg-rose-50 border-b border-rose-200 px-4 py-3 text-xs text-rose-900">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start sm:items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                <strong>Firestore Free Daily Read Quota Exceeded:</strong> The project&apos;s free daily read units limit has been reached. Quota resets tomorrow, or you can upgrade the database in Firebase Console. Local offline cache will still show previously synced data when available.
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <a
                href={FIRESTORE_QUOTA_UPGRADE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-rose-800 underline hover:text-rose-950"
              >
                Open Firebase Database
              </a>
              <a
                href={FIRESTORE_PRICING_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-stone-700 underline hover:text-stone-900"
              >
                Quota Details
              </a>
              <button
                type="button"
                onClick={() => setDismissedQuotaBanner(true)}
                className="text-rose-500 hover:text-rose-800 ml-1"
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {selectedCourse ? (
          <div className="space-y-6">
            {/* Return to Home Page Link */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setSelectedCourse(null);
                  setSelectedUnit(null);
                  setActiveTab('units');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-amber-800 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>All Courses &amp; Papers</span>
              </button>
            </div>

            {/* Course Overview Banner */}
            <div className="bg-white rounded-2xl border border-stone-200/90 p-6 md:p-8 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-amber-100 text-amber-900 border border-amber-200">
                    {selectedCourse.code}
                  </span>
                  {isPracticalCourse && (
                    <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-stone-900 text-amber-300">
                      Practical Paper · Question-Wise
                    </span>
                  )}
                  {isPracticalCourse && selectedCourse.programmingLanguage && (
                    <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200">
                      {selectedCourse.programmingLanguage}
                    </span>
                  )}
                  <span className="text-xs text-stone-500 font-medium">
                    {selectedCourse.department || 'Academic Department'} • {selectedCourse.semester || 'Semester'}
                  </span>
                  {isAdmin && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                      Admin Access Active
                    </span>
                  )}
                </div>
                <h1 className="text-2xl md:text-3xl font-serif font-bold text-stone-900 tracking-tight">
                  {selectedCourse.title}
                </h1>
                {selectedCourse.description && (
                  <p className="text-xs md:text-sm text-stone-600 max-w-3xl leading-relaxed">
                    {selectedCourse.description}
                  </p>
                )}
              </div>

              {isAdmin && (
                <button
                  onClick={() => {
                    setCourseToEdit(selectedCourse);
                    setIsCourseEditorOpen(true);
                  }}
                  className="p-2.5 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-600 hover:text-stone-900 transition-colors"
                  title="Edit Course Settings & Syllabus"
                >
                  <Settings className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Navigation Tabs */}
            <div className="flex items-center justify-between border-b border-stone-200/90 bg-white/70 backdrop-blur rounded-xl px-2 shadow-xs overflow-x-auto">
              <div className="flex items-center gap-1">
                {isPracticalCourse ? (
                  <button
                    onClick={() => setActiveTab('practical_questions')}
                    className={`flex items-center gap-2 py-3 px-4 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
                      activeTab === 'practical_questions'
                        ? 'border-amber-600 text-amber-900 font-bold'
                        : 'border-transparent text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <HelpCircle className="w-4 h-4 text-amber-600" />
                    <span>Questions ({currentQuestions.length})</span>
                  </button>
                ) : (
                  <button
                    onClick={() => setActiveTab('units')}
                    className={`flex items-center gap-2 py-3 px-4 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
                      activeTab === 'units'
                        ? 'border-amber-600 text-amber-900 font-bold'
                        : 'border-transparent text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <Layers className="w-4 h-4 text-amber-600" />
                    <span>Syllabus ({currentUnits.length})</span>
                  </button>
                )}

                <button
                  onClick={() => setActiveTab('notes')}
                  className={`flex items-center gap-2 py-3 px-4 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
                    activeTab === 'notes'
                      ? 'border-amber-600 text-amber-900 font-bold'
                      : 'border-transparent text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <FileText className="w-4 h-4 text-amber-600" />
                  <span>Notes ({currentWordNotes.length})</span>
                </button>

                {!isPracticalCourse && (
                  <>
                    <button
                      onClick={() => setActiveTab('1M')}
                      className={`flex items-center gap-1.5 py-3 px-3.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
                        activeTab === '1M'
                          ? 'border-amber-600 text-amber-900 font-bold'
                          : 'border-transparent text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-mono text-[10px] font-bold">
                        1M
                      </span>
                      <span>1M ({questions1M.length})</span>
                    </button>

                    <button
                      onClick={() => setActiveTab('2M')}
                      className={`flex items-center gap-1.5 py-3 px-3.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
                        activeTab === '2M'
                          ? 'border-amber-600 text-amber-900 font-bold'
                          : 'border-transparent text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-mono text-[10px] font-bold">
                        2M
                      </span>
                      <span>2M ({questions2M.length})</span>
                    </button>

                    <button
                      onClick={() => setActiveTab('5M')}
                      className={`flex items-center gap-1.5 py-3 px-3.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
                        activeTab === '5M'
                          ? 'border-amber-600 text-amber-900 font-bold'
                          : 'border-transparent text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-mono text-[10px] font-bold">
                        5M
                      </span>
                      <span>5M ({questions5M.length})</span>
                    </button>

                    <button
                      onClick={() => setActiveTab('8M')}
                      className={`flex items-center gap-1.5 py-3 px-3.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
                        activeTab === '8M'
                          ? 'border-amber-600 text-amber-900 font-bold'
                          : 'border-transparent text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-mono text-[10px] font-bold">
                        8M
                      </span>
                      <span>8M ({questions8M.length})</span>
                    </button>
                  </>
                )}

                <button
                  onClick={() => setActiveTab('library')}
                  className={`flex items-center gap-2 py-3 px-4 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
                    activeTab === 'library'
                      ? 'border-amber-600 text-amber-900 font-bold'
                      : 'border-transparent text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <BookMarked className="w-4 h-4 text-amber-600" />
                  <span>Reference Textbooks ({currentBooks.length})</span>
                </button>
              </div>

              {/* Admin Format Badge */}
              <div className="hidden md:flex items-center gap-2 text-[11px] text-stone-500 font-mono pr-2">
                <span>Admin Format:</span>
                <span className="font-semibold text-stone-800 uppercase px-2 py-0.5 rounded bg-stone-100">
                  {selectedCourse.answerFormat || 'Detailed Academic'}
                </span>
              </div>
            </div>

            {/* Tab Views */}
            {isPracticalCourse && activeTab === 'practical_questions' && (
              <PracticalQuestionsView
                course={selectedCourse}
                questions={currentQuestions}
                isAdmin={isAdmin}
                onSaveQuestion={handleSaveQuestion}
                onUpdateQuestion={handleUpdateQuestion}
                onRequestDeleteQuestion={(q) => setQuestionToDelete(q)}
                userId={currentUser?.uid || 'guest-admin'}
                userName={resolvedUserName || 'Course Admin'}
              />
            )}

            {!isPracticalCourse && activeTab === 'units' && (
              <UnitNotesView
                course={selectedCourse}
                units={currentUnits}
                activeUnit={selectedUnit}
                onSelectUnit={(u) => setSelectedUnit(u)}
                books={currentBooks}
                questions={currentQuestions}
                isAdmin={isAdmin}
                onOpenAddQuestion={(unitId) => {
                  setAddQuestionDefaultUnitId(unitId);
                  setAddQuestionDefaultMarks(undefined);
                  setIsAddQuestionOpen(true);
                }}
                onUpdateUnitNotes={handleUpdateUnitNotes}
                onAskQuestionAboutUnit={(unit) => {
                  setSelectedUnit(unit);
                  setAddQuestionDefaultUnitId(unit.id);
                  setAddQuestionDefaultMarks(undefined);
                  setIsAddQuestionOpen(true);
                }}
                onOpenEditCourse={() => {
                  setCourseToEdit(selectedCourse);
                  setIsCourseEditorOpen(true);
                }}
                onSaveQuestion={handleSaveQuestion}
                onEditQuestion={isAdmin ? (q) => setQuestionToEdit(q) : undefined}
                onDeleteQuestion={
                  isAdmin
                    ? async (questionId) => {
                        const found = questions.find((item) => item.id === questionId);
                        if (found) setQuestionToDelete(found);
                      }
                    : undefined
                }
                onEditUnit={isAdmin ? (unit) => setUnitToEdit(unit) : undefined}
                onDeleteUnit={isAdmin ? (unit) => setUnitToDelete(unit) : undefined}
                userId={currentUser?.uid || 'guest-admin'}
                userName={resolvedUserName || 'Course Admin'}
              />
            )}

            {!isPracticalCourse && (activeTab === '1M' || activeTab === '2M' || activeTab === '5M' || activeTab === '8M') && (() => {
              const markNumberMap: Record<'1M' | '2M' | '5M' | '8M', number> = {
                '1M': 1,
                '2M': 2,
                '5M': 5,
                '8M': 8,
              };
              const markLabelMap: Record<'1M' | '2M' | '5M' | '8M', string> = {
                '1M': '1 Mark Questions (Group A • Objective & Very Short Answer)',
                '2M': '2 Marks Questions (Group B • Short Answer)',
                '5M': '5 Marks Questions (Group C • Medium Descriptive)',
                '8M': '8 Marks Questions (Group D • Long Answer / Essay)',
              };
              const activeMarkValue = markNumberMap[activeTab];
              const tabQuestions = getQuestionsByMarkTab(activeTab);

              return (
                <div className="bg-white rounded-2xl border border-stone-200/90 p-6 md:p-8 shadow-sm space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded bg-amber-500 text-stone-950 font-mono text-xs font-bold">
                          {activeTab}
                        </span>
                        <h2 className="text-xl font-serif font-bold text-stone-900">
                          {markLabelMap[activeTab]}
                        </h2>
                      </div>
                      <p className="text-xs text-stone-500 mt-1">
                        Showing {tabQuestions.length} curated {activeMarkValue}-mark {tabQuestions.length === 1 ? 'question' : 'questions'} for {selectedCourse.code}: {selectedCourse.title}
                      </p>
                    </div>

                    {isAdmin && (
                      <button
                        onClick={() => {
                          setAddQuestionDefaultUnitId(selectedUnit?.id || currentUnits[0]?.id);
                          setAddQuestionDefaultMarks(activeMarkValue);
                          setIsAddQuestionOpen(true);
                        }}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow transition-all shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add {activeTab} Question</span>
                      </button>
                    )}
                  </div>

                  {tabQuestions.length === 0 ? (
                    <div className="p-10 text-center rounded-xl bg-stone-50 border border-stone-200/80">
                      <HelpCircle className="w-10 h-10 text-amber-500/60 mx-auto mb-2.5" />
                      <h3 className="font-serif font-bold text-base text-stone-800">
                        No {activeTab} Questions Added Yet
                      </h3>
                      <p className="text-xs text-stone-500 max-w-md mx-auto mt-1">
                        {isAdmin
                          ? `Click "Add ${activeTab} Question" to create or bulk-paste ${activeMarkValue}-mark exam questions and model answers.`
                          : `No ${activeMarkValue}-mark questions have been published for this course yet.`}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {tabQuestions.map((q, idx) => {
                        const isExpanded = Boolean(expandedMarksQuestions[q.id]);
                        const linkedUnit = currentUnits.find((u) => u.id === q.unitId);
                        return (
                          <div
                            key={q.id}
                            className="rounded-xl border border-stone-200 bg-stone-50 hover:border-amber-300 transition-all overflow-hidden shadow-xs"
                          >
                            <button
                              onClick={() =>
                                setExpandedMarksQuestions((prev) => ({
                                  ...prev,
                                  [q.id]: !prev[q.id],
                                }))
                              }
                              className="w-full text-left p-4 flex items-start justify-between gap-3"
                            >
                              <div className="flex items-start gap-3">
                                <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-900 text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                                  Q{idx + 1}
                                </span>
                                <div>
                                  <div className="font-semibold text-stone-900 text-sm leading-snug">
                                    <LatexText text={q.question} />
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-stone-500 font-mono">
                                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                                      {getSectionForMarks(q.marks)} • {q.marks || activeMarkValue} {Number(q.marks || activeMarkValue) === 1 ? 'Mark' : 'Marks'}
                                    </span>
                                    {linkedUnit && (
                                      <>
                                        <span>•</span>
                                        <span className="text-stone-700 font-medium">
                                          {linkedUnit.title}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isAdmin && (
                                  <>
                                    <span
                                      role="button"
                                      tabIndex={0}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setQuestionToEdit(q);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          setQuestionToEdit(q);
                                        }
                                      }}
                                      className="p-1.5 rounded-lg text-stone-400 hover:text-amber-700 hover:bg-amber-50 transition-colors"
                                      title="Edit Question"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </span>
                                    <span
                                      role="button"
                                      tabIndex={0}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setQuestionToDelete(q);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          setQuestionToDelete(q);
                                        }
                                      }}
                                      className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                      title={q.pdfDataUrl ? 'Delete PDF' : 'Delete Question'}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </span>
                                  </>
                                )}
                                <div className="p-1 text-stone-400">
                                  {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                </div>
                              </div>
                            </button>

                            {isExpanded && (
                              <div className="p-5 pt-0 border-t border-stone-200/80 bg-white space-y-4">
                                {q.pdfDataUrl ? (
                                  <AnswerDocumentViewer
                                    collectionName="questions"
                                    docId={q.id}
                                    inlineDataUrl={q.pdfDataUrl}
                                    fileName={q.pdfFileName}
                                    mimeType={q.mimeType}
                                  />
                                ) : (
                                  <>
                                    <div className="text-xs text-stone-500 font-mono uppercase mb-2 mt-3">Model Answer:</div>
                                    <MarkdownView content={q.answer} />
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {activeTab === 'notes' && (
              <WordNotesTabView
                course={selectedCourse}
                units={currentUnits}
                wordNotes={currentWordNotes}
                isAdmin={isAdmin}
                onSaveWordNote={handleSaveWordNote}
                onDeleteWordNote={handleDeleteWordNote}
                userId={currentUser?.uid || 'guest-admin'}
                userName={resolvedUserName || 'Course Admin'}
              />
            )}

            {activeTab === 'library' && (
              <ReferenceLibraryView
                course={selectedCourse}
                books={currentBooks}
                isAdmin={isAdmin}
                onOpenBookManager={() => setIsBookManagerOpen(true)}
                onDeleteBook={handleDeleteBook}
              />
            )}
          </div>
        ) : (
          <HomePage
            courses={courses}
            units={units}
            books={books}
            questions={questions}
            wordNotes={wordNotes}
            userName={resolvedUserName}
            isAdmin={isAdmin}
            isLoading={!coursesLoaded}
            onSelectCourse={(course) => {
              handleSelectCourse(course);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onCreateCourse={() => {
              setCourseToEdit(null);
              setIsCourseEditorOpen(true);
            }}
          />
        )}
      </main>

      {/* Course Footer Navigation & Unique Visitors (30s+) */}
      {selectedCourse ? (
        <MobileFooterNav
          activeTab={activeTab}
          onSelectTab={(tab) => setActiveTab(tab)}
          isPractical={isPracticalCourse}
          questionsCount={currentQuestions.length}
          unitsCount={currentUnits.length}
          booksCount={currentBooks.length}
          notesCount={currentWordNotes.length}
          courseVisitorCount={courseVisitorCounts[selectedCourse.id] || 0}
          onQuickAddQuestion={
            selectedCourse && isAdmin
              ? () => {
                  setAddQuestionDefaultUnitId(selectedUnit?.id || currentUnits[0]?.id);
                  setIsAddQuestionOpen(true);
                }
              : undefined
          }
        />
      ) : (
        /* Home Page Footer with Total Unique Visitors (30s+) Across All Courses */
        <footer className="mt-auto border-t border-stone-200/90 bg-white/95 backdrop-blur-sm">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-stone-600">
            <div className="font-serif font-semibold text-stone-800">
              Academic Study Portal
            </div>
            <div
              className="flex items-center gap-2 font-mono text-stone-600"
              title="Sum of unique visitors who spent at least 30 seconds across all courses"
            >
              <Users className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>TOTAL VISITORS:</span>
              <span className="font-bold text-amber-800 tabular-nums">
                {totalQualifiedVisitors.toLocaleString()}
              </span>
            </div>
          </div>
        </footer>
      )}

      {/* Modals */}
      {isAdmin && isBookManagerOpen && (
        <BookManagerModal
          isOpen={isBookManagerOpen}
          onClose={() => setIsBookManagerOpen(false)}
          books={books}
          currentCourse={selectedCourse}
          courses={courses}
          onUploadBook={handleUploadBook}
          onDeleteBook={handleDeleteBook}
          userId={currentUser?.uid || 'guest-admin'}
        />
      )}

      {isAdmin && isCourseEditorOpen && (
        <CourseEditorModal
          isOpen={isCourseEditorOpen}
          onClose={() => setIsCourseEditorOpen(false)}
          courseToEdit={courseToEdit}
          existingUnits={
            courseToEdit ? units.filter((u) => u.courseId === courseToEdit.id) : []
          }
          onEditUnit={(unit) => setUnitToEdit(unit)}
          onDeleteUnit={(unit) => setUnitToDelete(unit)}
          onSaveCourse={handleSaveCourse}
          userId={currentUser?.uid || 'guest-admin'}
        />
      )}

      {isAddQuestionOpen && selectedCourse && (
        <AddQuestionModal
          isOpen={isAddQuestionOpen}
          onClose={() => setIsAddQuestionOpen(false)}
          course={selectedCourse}
          units={currentUnits}
          books={currentBooks}
          defaultUnitId={addQuestionDefaultUnitId}
          defaultMarks={addQuestionDefaultMarks}
          onSaveQuestion={handleSaveQuestion}
          userId={currentUser?.uid || 'guest-admin'}
          userName={resolvedUserName || 'Course Admin'}
        />
      )}

      {isAdmin && questionToEdit && (
        <EditQuestionModal
          key={questionToEdit.id}
          isOpen={true}
          onClose={() => setQuestionToEdit(null)}
          question={questionToEdit}
          units={currentUnits}
          onUpdateQuestion={handleUpdateQuestion}
        />
      )}

      {isAdmin && questionToDelete && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!isDeletingQuestion) setQuestionToDelete(null);
          }}
        >
          <div
            className="bg-white rounded-2xl border border-stone-200 max-w-md w-full p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-serif font-bold text-stone-900">
                  {questionToDelete.pdfDataUrl ? 'Confirm Delete PDF' : 'Confirm Delete Question'}
                </h3>
                <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                  Are you sure you want to permanently delete{' '}
                  <span className="font-semibold text-stone-900 break-words">
                    {questionToDelete.pdfFileName || questionToDelete.question}
                  </span>
                  ? This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-stone-100">
              <button
                type="button"
                disabled={isDeletingQuestion}
                onClick={() => setQuestionToDelete(null)}
                className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-100 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingQuestion}
                onClick={async () => {
                  try {
                    setIsDeletingQuestion(true);
                    await handleDeleteQuestion(questionToDelete.id);
                    setQuestionToDelete(null);
                  } finally {
                    setIsDeletingQuestion(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
              >
                {isDeletingQuestion
                  ? 'Deleting...'
                  : questionToDelete.pdfDataUrl
                  ? 'Delete PDF'
                  : 'Delete Question'}
              </button>
            </div>
          </div>
        </div>
      )}

      {isAdmin && unitToEdit && (
        <EditUnitModal
          key={unitToEdit.id}
          isOpen={true}
          onClose={() => setUnitToEdit(null)}
          unit={unitToEdit}
          courseLabel={
            selectedCourse ? `${selectedCourse.code}: ${selectedCourse.title}` : undefined
          }
          onUpdateUnit={handleUpdateUnit}
        />
      )}

      {isAdmin && unitToDelete && (
        <div
          className="fixed inset-0 z-[60] bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!isDeletingUnit) setUnitToDelete(null);
          }}
        >
          <div
            className="bg-white rounded-2xl border border-stone-200 max-w-md w-full p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-serif font-bold text-stone-900">
                  Confirm Remove Unit
                </h3>
                <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                  Are you sure you want to permanently remove{' '}
                  <span className="font-semibold text-stone-900 break-words">
                    {unitToDelete.title}
                  </span>{' '}
                  from this course/paper? This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-stone-100">
              <button
                type="button"
                disabled={isDeletingUnit}
                onClick={() => setUnitToDelete(null)}
                className="px-4 py-2 rounded-xl border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-100 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingUnit}
                onClick={async () => {
                  try {
                    setIsDeletingUnit(true);
                    await handleDeleteUnit(unitToDelete.id);
                    setUnitToDelete(null);
                  } finally {
                    setIsDeletingUnit(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
              >
                {isDeletingUnit ? 'Removing...' : 'Remove Unit'}
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminAuthModal
        isOpen={isAdminAuthModalOpen}
        onClose={() => setIsAdminAuthModalOpen(false)}
        currentUser={currentUser}
        isVerifiedAdmin={isVerifiedAdmin}
      />
    </div>
  );
}
