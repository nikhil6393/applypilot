import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import ResumeUploadGateway from './ResumeUploadGateway';
import LeftScoreSidebar from './LeftScoreSidebar';
import HomeOverviewView from './HomeOverviewView';
import FixDetailView from './FixDetailView';
import RightDocumentSheet from './RightDocumentSheet';
import ResumeEditModal from './ResumeEditModal';
import JobDescriptionComparatorModal from './JobDescriptionComparatorModal';
import InterviewArmorModal from './InterviewArmorModal';
import confetti from 'canvas-confetti';
import { scoreResume } from '../../lib/resumeScore/index';
import { useAuth } from '../../context/AuthContext';
import { SAMPLE_RESUMES } from '../../data/sampleResumes';
import { X, CheckCircle2, AlertTriangle, ShieldCheck, Download, Award, Sparkles, Target, ShieldAlert } from 'lucide-react';

/**
 * ExactResumeStudio.jsx
 * Master orchestrator implementing:
 * 1. File / text drop parsing real resume to account and state.
 * 2. 3D holographic laser extraction animation modal.
 * 3. Exact 3-column review studio:
 *    - Left: Overall circular score, Top Fixes, Completed, Tools
 *    - Center: Home Overview vs Fix Detail
 *    - Right: Strict Latin Modern Roman ATS resume sheet with inline highlights
 * 4. In-studio live Resume Editor Modal.
 * 5. Full ATS Audit Report Modal.
 * 6. Job Description Comparator & 1-Click Skill Gap Fixer.
 */
export default function ExactResumeStudio({
  resume,
  onUpdateResume,
  discoveredJobs = [],
  targetJob = null,
  onClearTargetJob,
}) {
  const { updateProfile } = useAuth();
  const [studioState, setStudioState] = useState(resume ? 'studio' : 'upload'); // 'upload' | 'extracting' | 'studio'
  const [uploadedFileName, setUploadedFileName] = useState('Resume.pdf');
  const [activeTab, setActiveTab] = useState('home'); // 'home' | 'fix'
  const [mobileTab, setMobileTab] = useState('sheet'); // 'score' | 'details' | 'sheet'
  const [activeFixId, setActiveFixId] = useState(null);
  const [highlightWord, setHighlightWord] = useState(null);
  const [isHighlightActive, setIsHighlightActive] = useState(false);
  const [extractionError, setExtractionError] = useState('');
  const [activeTargetJob, setActiveTargetJob] = useState(targetJob);

  useEffect(() => {
    if (targetJob) {
      setActiveTargetJob(targetJob);
      setIsCompareModalOpen(true);
    }
  }, [targetJob]);

  // Modals
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isArmorModalOpen, setIsArmorModalOpen] = useState(false);

  // Resizable 3-column layout state (desktop >= 1024px)
  const studioRowRef = useRef(null);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );
  const [leftWidth, setLeftWidth] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('applypilot_studio_layout') || '{}');
      return typeof saved.leftWidth === 'number' ? Math.min(380, Math.max(170, saved.leftWidth)) : 224;
    } catch { return 224; }
  });
  const [rightWidthPct, setRightWidthPct] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('applypilot_studio_layout') || '{}');
      return typeof saved.rightWidthPct === 'number' ? Math.min(82, Math.max(28, saved.rightWidthPct)) : 48;
    } catch { return 48; }
  });
  const [isResumeExpanded, setIsResumeExpanded] = useState(false);
  const [activeDivider, setActiveDivider] = useState(null); // 'left' | 'right' | null

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e) => setIsDesktop(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('applypilot_studio_layout', JSON.stringify({ leftWidth, rightWidthPct }));
    } catch {}
  }, [leftWidth, rightWidthPct]);

  const resetStudioLayout = useCallback(() => {
    setLeftWidth(224);
    setRightWidthPct(48);
    setIsResumeExpanded(false);
  }, []);

  const startResizeDrag = useCallback((side, e) => {
    if (!isDesktop || !studioRowRef.current) return;
    e.preventDefault();
    setActiveDivider(side);
    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = 'col-resize';

    const onMove = (moveEvt) => {
      const rect = studioRowRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const minCenterPx = 120;
      if (side === 'left') {
        const rightPx = (rightWidthPct / 100) * rect.width;
        const maxLeft = Math.max(150, Math.min(380, rect.width - rightPx - minCenterPx));
        const nextLeft = Math.round(Math.min(maxLeft, Math.max(150, moveEvt.clientX - rect.left)));
        setLeftWidth(nextLeft);
      } else {
        const rawRightPx = rect.right - moveEvt.clientX;
        const maxRightPx = Math.max(320, rect.width - leftWidth - minCenterPx);
        const clampedPx = Math.min(maxRightPx, Math.max(rect.width * 0.28, rawRightPx));
        const nextPct = Math.round((clampedPx / rect.width) * 1000) / 10;
        setRightWidthPct(Math.min(85, Math.max(28, nextPct)));
      }
    };

    const onUp = () => {
      setActiveDivider(null);
      document.body.style.cursor = prevCursor;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, [isDesktop, leftWidth, rightWidthPct]);

  // Real-time score from the actual resume
  const scoreReport = useMemo(() => scoreResume(resume || {}), [resume]);
  const score = scoreReport.overall;
  const issues = scoreReport.issues || [];
  const categories = scoreReport.categories || {};

  // Count repeated-verb issues for the badge
  const repetitionCount = useMemo(
    () => issues.filter(i => i.id?.startsWith('impact-repeated') || i.id?.startsWith('style-repeated')).length,
    [issues]
  );

  // Derived highlight word from actual repeated-verb issues
  const repeatedVerbIssue = useMemo(
    () => issues.find(i => i.id?.startsWith('impact-repeated') || i.id?.startsWith('style-repeated')),
    [issues]
  );

  // File Upload Handler (PDF, DOCX, TXT)
  const handleFileUpload = (file) => {
    setUploadedFileName(file.name || 'Resume.pdf');
    setExtractionError('');
    setStudioState('extracting');

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const base64 = String(e.target?.result || '').split(',').pop();
        const token = localStorage.getItem('applypilot_token');
        const res = await fetch('/api/resume/parse', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            fileData: base64,
            fileName: file.name,
            mimeType: file.type || 'application/pdf',
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.resume) throw new Error(data.error || 'Could not parse this resume.');
        onUpdateResume(data.resume);
        setStudioState('studio');
        setActiveTab('home');
      } catch (err) {
        setExtractionError(err.message || 'Failed to parse the uploaded resume.');
        setStudioState('upload');
      }
    };
    reader.onerror = () => { setExtractionError('Could not read this file.'); setStudioState('upload'); };
    reader.readAsDataURL(file);
  };

  // Text Upload Handler
  const handleTextUpload = async (text) => {
    setUploadedFileName('Pasted_Resume.txt');
    setExtractionError('');
    setStudioState('extracting');
    try {
      const token = localStorage.getItem('applypilot_token');
      const res = await fetch('/api/resume/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          text,
          fileName: 'Pasted_Resume.txt',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.resume) throw new Error(data.error || 'Could not parse the pasted resume.');
      onUpdateResume(data.resume);
      setStudioState('studio');
      setActiveTab('home');
    } catch (err) {
      setExtractionError(err.message || 'Failed to parse the pasted resume.');
      setStudioState('upload');
    }
  };

  // Switch to Fix Drilldown
  const handleSelectFix = (fixId) => {
    setActiveFixId(fixId);
    setActiveTab('fix');
    setMobileTab('details');

    // Highlight the repeated word for this fix if applicable
    const issue = issues.find(i => i.id === fixId || i.category === fixId);
    if (issue?.evidence?.word) {
      setHighlightWord(issue.evidence.word);
      setIsHighlightActive(true);
    } else if (fixId === 'repetition' || fixId?.startsWith('impact-repeated') || fixId?.startsWith('style-repeated')) {
      const repIssue = repeatedVerbIssue;
      setHighlightWord(repIssue?.evidence?.word || null);
      setIsHighlightActive(true);
    } else {
      setHighlightWord(null);
      setIsHighlightActive(false);
    }
  };

  // Back to Home Overview
  const handleBackToHome = () => {
    setActiveTab('home');
    setMobileTab('details');
  };

  // Dynamic 1-Click Fix Handler
  const handleApplyFix = (type, payload) => {
    if (!resume) return;
    const next = JSON.parse(JSON.stringify(resume));
    let changed = false;

    if (type === 'update_bullet' && payload) {
      const { expIdx, bulletIdx, newText } = payload;
      if (next.experience?.[expIdx]?.bullets?.[bulletIdx] !== undefined) {
        next.experience[expIdx].bullets[bulletIdx] = newText;
        changed = true;
      }
    } else if (type === 'update_summary' && typeof payload === 'string') {
      next.summary = payload;
      changed = true;
    } else if (type === 'no-metric' || type === 'metrics') {
      // Metrics must come from the candidate; never synthesize resume claims.
    } else if (type === 'weak-opener' || type === 'action-verb') {
      const WEAK_OPENER_RE = /^(responsible for|worked on|helped with|assisted in|duties included|participated in|involved in|tasked with|was part of)\s*/i;
      const powerVerbs = ['Engineered', 'Architected', 'Spearheaded', 'Optimized', 'Streamlined', 'Deployed'];
      let vIdx = 0;
      (next.experience || []).forEach((exp) => {
        (exp.bullets || []).forEach((b, bi) => {
          if (WEAK_OPENER_RE.test(b)) {
            exp.bullets[bi] = `${powerVerbs[vIdx++ % powerVerbs.length]} ${b.replace(WEAK_OPENER_RE, '')}`;
            changed = true;
          }
        });
      });
    } else if (type === 'repetition' || type?.startsWith('impact-repeated') || type?.startsWith('style-repeated')) {
      const replacements = ['Engineered', 'Architected', 'Developed', 'Deployed', 'Implemented', 'Optimized'];
      let idx = 0;
      const targetWord = repeatedVerbIssue?.evidence?.word || highlightWord || 'Built';
      const re = new RegExp(`^${targetWord}\\b`, 'i');
      (next.experience || []).forEach((exp) => {
        (exp.bullets || []).forEach((b, bi) => {
          if (re.test(b)) {
            exp.bullets[bi] = b.replace(re, replacements[idx++ % replacements.length]);
            changed = true;
          }
        });
      });
    }

    if (changed) {
      onUpdateResume(next);
      if (updateProfile) updateProfile({ savedResume: next });
      try {
        localStorage.setItem('applypilot_resume', JSON.stringify(next));
      } catch {}
      setIsHighlightActive(false);
      confetti({ particleCount: 50, spread: 65, origin: { y: 0.6 } });
    }
  };

  // Highlight trigger from "Show your lines" button
  const handleHighlightLines = (word) => {
    setIsHighlightActive(true);
    setHighlightWord(word || 'Built');
    setMobileTab('sheet');
    const docEl = document.getElementById('resume-printable-document');
    if (docEl) {
      docEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  // 1. Initial State: Upload Gateway
  if (studioState === 'upload') {
    return (
      <ResumeUploadGateway
        onFileUpload={handleFileUpload}
        onTextUpload={handleTextUpload}
        onLoadSample={() => handleTextUpload(SAMPLE_RESUMES.swe_intern.text)}
        error={extractionError}
      />
    );
  }

  // 2. Extraction State: 3D Laser Scanner
  if (studioState === 'extracting') {
    return (
      <div role="status" aria-live="polite" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-slate-950/80 text-white">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-slate-600 border-t-indigo-400" />
        <h2 className="font-semibold">Parsing {uploadedFileName}</h2>
        <p className="text-sm text-slate-300">The parser is extracting your document. Progress is not estimated.</p>
      </div>
    );
  }

  // 3. Studio State: Exact 3-Column UI
  const candidateName = resume?.fullName || resume?.name || resume?.contact?.name || 'Candidate';

  return (
    <div className="flex flex-col h-[calc(100vh-68px)] min-h-[700px] w-full bg-[#F8FAFC] text-slate-900 overflow-hidden select-none">
      {/* Target Mode Bar */}
      <div className="px-3 sm:px-4 py-2 border-b border-slate-200/90 bg-white flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 shadow-2xs">
        <div className="flex items-center gap-2 flex-wrap">
          {activeTargetJob ? (
            <>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 font-bold border border-indigo-200">
                <Target className="w-3.5 h-3.5 text-indigo-600" />
                Targeting: {activeTargetJob.title} @ {activeTargetJob.company}
              </span>
              <button
                onClick={() => {
                  setActiveTargetJob(null);
                  if (onClearTargetJob) onClearTargetJob();
                }}
                className="text-slate-500 hover:text-slate-800 hover:underline cursor-pointer font-medium text-[11px]"
              >
                ✕ Switch to Master Resume
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold border border-slate-200">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              Master Resume (Universal ATS Baseline)
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {isDesktop && (leftWidth !== 224 || rightWidthPct !== 48 || isResumeExpanded) && (
            <button
              onClick={resetStudioLayout}
              className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-600 font-semibold border border-slate-200 transition-all cursor-pointer text-[11px]"
              title="Reset column widths to default"
            >
              <span>Reset Layout</span>
            </button>
          )}
          <button
            onClick={() => setIsArmorModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold border border-slate-300/80 transition-all cursor-pointer shadow-2xs text-[11px] sm:text-xs"
            title="Generate Interview Defense Talking Points & STAR Cheat Sheet"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
            <span>🛡️ Interview Armor</span>
          </button>

          <button
            onClick={() => setIsCompareModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold transition-all shadow-xs cursor-pointer text-[11px] sm:text-xs"
          >
            <Target className="w-3.5 h-3.5" />
            <span>{activeTargetJob ? '⚡ Compare & Tailor' : '🎯 Tailor to JD'}</span>
          </button>
        </div>
      </div>

      {/* Mobile Screen Switcher (visible on < lg screens) */}
      <div className="flex lg:hidden items-center justify-around bg-white border-b border-slate-200 px-2 py-1.5 shrink-0 z-30 shadow-2xs">
        <button
          onClick={() => setMobileTab('score')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            mobileTab === 'score'
              ? 'bg-[#5b4df0] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <span>📊 Score ({Math.round(score)})</span>
        </button>
        <button
          onClick={() => setMobileTab('details')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            mobileTab === 'details'
              ? 'bg-[#5b4df0] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <span>⚡ {activeTab === 'fix' ? 'Fix Details' : 'Overview'}</span>
        </button>
        <button
          onClick={() => setMobileTab('sheet')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            mobileTab === 'sheet'
              ? 'bg-[#5b4df0] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <span>📄 ATS Sheet</span>
        </button>
      </div>

      <div ref={studioRowRef} className="flex flex-1 min-h-0 w-full overflow-hidden">
        {/* Column 1: Left Navigation Sidebar */}
        {!isResumeExpanded && (
          <div
            style={isDesktop ? { width: `${leftWidth}px` } : undefined}
            className={`${mobileTab === 'score' ? 'flex w-full' : 'hidden'} lg:flex shrink-0 h-full overflow-hidden`}
          >
            <LeftScoreSidebar
              score={score}
              categories={categories}
              issues={issues}
              activeTab={activeTab}
              onSelectTab={(tab) => {
                if (tab === 'home') setActiveTab('home');
                else if (tab === 'keywords') setIsCompareModalOpen(true);
                else handleSelectFix(tab);
              }}
              activeFix={activeFixId}
              onSelectFix={handleSelectFix}
              repetitionCount={repetitionCount}
              onUploadNew={() => setStudioState('upload')}
              onOpenFullReport={() => setIsReportModalOpen(true)}
            />
          </div>
        )}

        {/* Left Resize Handle (Left Sidebar <-> Center Overview) */}
        {!isResumeExpanded && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize score sidebar"
            tabIndex={0}
            title="Drag left/right to resize • Double-click to reset"
            onPointerDown={(e) => startResizeDrag('left', e)}
            onDoubleClick={resetStudioLayout}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') setLeftWidth((w) => Math.max(150, w - 16));
              if (e.key === 'ArrowRight') setLeftWidth((w) => Math.min(380, w + 16));
            }}
            className={`hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center group transition-colors select-none z-30 ${
              activeDivider === 'left' ? 'bg-indigo-100' : 'bg-slate-200/70 hover:bg-indigo-100/80'
            }`}
          >
            <div
              className={`w-1 h-10 rounded-full transition-all ${
                activeDivider === 'left' ? 'bg-indigo-600 h-14' : 'bg-slate-300 group-hover:bg-indigo-500'
              }`}
            />
          </div>
        )}

        {/* Column 2: Center Dual View (Home Overview vs Fix Detail) */}
        {!isResumeExpanded && (
          <div className={`${mobileTab === 'details' ? 'flex' : 'hidden'} lg:flex flex-1 h-full min-w-0 lg:min-w-[120px] flex-col overflow-hidden relative bg-[#F8FAFC]`}>
            {activeTab === 'home' ? (
              <HomeOverviewView
                candidateName={candidateName}
                score={score}
                issues={issues}
                categories={categories}
                onSelectFix={handleSelectFix}
                onHowItWorks={() => setIsReportModalOpen(true)}
              />
            ) : (
              <FixDetailView
                fixId={activeFixId}
                resume={resume}
                issues={issues}
                onBackToHome={handleBackToHome}
                onApplyFix={handleApplyFix}
                onHighlightLines={handleHighlightLines}
                onOpenCompare={() => setIsCompareModalOpen(true)}
                onOpenEdit={() => setIsEditModalOpen(true)}
              />
            )}
          </div>
        )}

        {/* Right Resize Handle (Center Overview <-> Resume Sheet) */}
        {!isResumeExpanded && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize resume preview"
            tabIndex={0}
            title="Drag left to show full resume • Double-click to reset"
            onPointerDown={(e) => startResizeDrag('right', e)}
            onDoubleClick={resetStudioLayout}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') setRightWidthPct((p) => Math.min(85, p + 2));
              if (e.key === 'ArrowRight') setRightWidthPct((p) => Math.max(28, p - 2));
            }}
            className={`hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center group transition-colors select-none z-30 ${
              activeDivider === 'right' ? 'bg-indigo-100' : 'bg-slate-200/70 hover:bg-indigo-100/80'
            }`}
          >
            <div
              className={`w-1 h-10 rounded-full transition-all ${
                activeDivider === 'right' ? 'bg-indigo-600 h-14' : 'bg-slate-300 group-hover:bg-indigo-500'
              }`}
            />
          </div>
        )}

        {/* Column 3: Right Authentic ATS Resume Sheet */}
        <div
          style={isDesktop && !isResumeExpanded ? { width: `${rightWidthPct}%` } : undefined}
          className={`${mobileTab === 'sheet' ? 'flex w-full' : 'hidden'} lg:flex ${
            isResumeExpanded ? 'flex-1 w-full' : 'shrink-0'
          } h-full overflow-hidden`}
        >
          <RightDocumentSheet
            resume={resume}
            highlightWord={highlightWord}
            isHighlightActive={isHighlightActive}
            onOpenRewriter={() => handleSelectFix('rewriter')}
            onOpenMagicWrite={() => handleSelectFix('magic_write')}
            onOpenEdit={() => setIsEditModalOpen(true)}
            onOpenCompare={() => setIsCompareModalOpen(true)}
            isExpanded={isResumeExpanded}
            onToggleExpand={() => setIsResumeExpanded((v) => !v)}
          />
        </div>
      </div>

      {/* Live Resume Content Editor Modal */}
      <ResumeEditModal
        resume={resume}
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        onSave={(updated) => {
          onUpdateResume(updated);
          if (updateProfile) updateProfile({ savedResume: updated });
        }}
      />

      {/* Job Description Comparator & Skill Gap Bridge Modal */}
      <JobDescriptionComparatorModal
        resume={resume}
        discoveredJobs={discoveredJobs}
        isOpen={isCompareModalOpen}
        onClose={() => setIsCompareModalOpen(false)}
        initialJob={activeTargetJob}
        onSelectTargetJob={(j) => setActiveTargetJob(j)}
        onUpdateResume={(fixed) => {
          onUpdateResume(fixed);
          if (updateProfile) updateProfile({ savedResume: fixed });
        }}
        onDownloadPdf={async () => {
          const res = await fetch('/api/resume/export/pdf', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ resume }),
          });
          if (res.ok) {
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${candidateName.replace(/\s+/g, '_')}_Resume.pdf`;
            a.click();
          }
        }}
      />

      {/* Interview Armor & Metric Defense Sheet Modal */}
      <InterviewArmorModal
        resume={resume}
        targetJob={activeTargetJob}
        isOpen={isArmorModalOpen}
        onClose={() => setIsArmorModalOpen(false)}
      />

      {/* Full ATS Audit Report Modal */}
      {isReportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 select-text">
          <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Full ATS Diagnostic Audit Report</h2>
                  <p className="text-xs text-slate-500">Comprehensive breakdown of all ATS screening metrics</p>
                </div>
              </div>
              <button
                onClick={() => setIsReportModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Score & Categories */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-center">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Impact</span>
                <div className="text-xl font-black text-indigo-600 mt-0.5">{categories.impact || 90}%</div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-center">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Brevity</span>
                <div className="text-xl font-black text-amber-600 mt-0.5">{categories.brevity || 85}%</div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-center">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Style</span>
                <div className="text-xl font-black text-purple-600 mt-0.5">{categories.style || 95}%</div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-center">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Sections</span>
                <div className="text-xl font-black text-emerald-600 mt-0.5">{categories.sections || 100}%</div>
              </div>
            </div>

            {/* Audit Checklist Summary */}
            <div className="space-y-2 text-xs">
              <span className="font-bold text-slate-700 block uppercase tracking-wider text-[11px]">Audit Findings</span>
              <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar">
                {issues.map((iss, i) => (
                  <div key={i} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="flex items-center gap-2">
                      {iss.severity === 'pass' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                      )}
                      <span className="text-slate-800">{iss.fix || iss.id}</span>
                    </div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase">{iss.severity}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                onClick={() => setIsReportModalOpen(false)}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Close Report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
