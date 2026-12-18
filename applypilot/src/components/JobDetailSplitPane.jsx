import React from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  MapPin,
  Briefcase,
  ExternalLink,
  Bookmark,
  Sparkles,
  Building2,
  DollarSign,
  Clock,
  CheckCircle2,
  Share2,
  Globe,
  GraduationCap,
  Award,
  Users,
  FileCheck,
  Calendar,
  Gift,
  HelpCircle,
  TrendingUp,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { getSafeJobApplyUrl } from '../utils/jobUtils';
import { CompanyIcon } from './CompanyIcon';

function sanitizeJobHtml(dirtyHtml) {
  if (!dirtyHtml || typeof dirtyHtml !== 'string') return '';
  if (typeof window === 'undefined') return dirtyHtml;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(dirtyHtml, 'text/html');
    const blockedTags = ['script', 'style', 'iframe', 'frame', 'object', 'embed', 'form', 'input', 'button', 'link', 'meta'];
    blockedTags.forEach((tag) => {
      doc.body.querySelectorAll(tag).forEach((el) => el.remove());
    });
    const allElements = doc.body.querySelectorAll('*');
    allElements.forEach((el) => {
      for (let i = el.attributes.length - 1; i >= 0; i--) {
        const attr = el.attributes[i];
        const name = attr.name.toLowerCase();
        const value = attr.value.trim().toLowerCase();
        if (
          name.startsWith('on') ||
          value.startsWith('javascript:') ||
          value.startsWith('data:') ||
          value.startsWith('vbscript:')
        ) {
          el.removeAttribute(attr.name);
        }
      }
      if (el.tagName.toLowerCase() === 'a') {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
    });
    return doc.body.innerHTML;
  } catch {
    return dirtyHtml.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  }
}

// Generate realistic, structured responsibilities based on job title & domain
function getStructuredResponsibilities(job) {
  if (job.responsibilities && job.responsibilities.length > 0) {
    return job.responsibilities;
  }

  const titleLower = (job.title || '').toLowerCase();
  
  if (titleLower.includes('web') || titleLower.includes('frontend') || titleLower.includes('react')) {
    return [
      'Design, develop, and maintain clean, responsive web user interfaces using modern web technologies (HTML5, CSS3, JavaScript/TypeScript, and React).',
      'Collaborate with the engineering and product team to implement interactive features and translate wireframes into high-quality code.',
      'Optimize web applications for maximum speed, scalability, cross-browser compatibility, and mobile responsiveness.',
      'Integrate frontend components with RESTful backend APIs and microservices.',
      'Participate in agile sprints, daily standups, and peer code reviews to ensure industry-standard software quality.',
    ];
  }

  if (titleLower.includes('software') || titleLower.includes('backend') || titleLower.includes('full stack') || titleLower.includes('developer')) {
    return [
      'Architect, develop, and test backend endpoints, business logic, and API integrations.',
      'Write clean, modular, and maintainable code adhering to solid software engineering principles.',
      'Work with relational and NoSQL databases to design schemas, write optimized queries, and manage data flows.',
      'Debug, troubleshoot, and resolve performance bottlenecks across server and client layers.',
      'Participate in system design discussions and deliver sprint milestones on schedule.',
    ];
  }

  if (titleLower.includes('ai') || titleLower.includes('ml') || titleLower.includes('data') || titleLower.includes('python')) {
    return [
      'Build, train, evaluate, and fine-tune machine learning and deep learning models for production pipelines.',
      'Perform data preprocessing, exploratory data analysis (EDA), and feature engineering on real-world datasets.',
      'Deploy and containerize models using Docker, FastAPI, and cloud services for scalable inference.',
      'Collaborate on algorithmic optimization and benchmark model accuracy against established metrics.',
      'Document experimentation findings and present data insights to engineering leads.',
    ];
  }

  if (titleLower.includes('hr') || titleLower.includes('human resources') || titleLower.includes('talent')) {
    return [
      'Manage end-to-end recruitment lifecycle: sourcing, screening, interviewing, and scheduling candidate rounds.',
      'Coordinate with hiring managers to define job requisitions and candidate criteria.',
      'Maintain candidate databases, track onboarding pipelines, and support employee engagement programs.',
      'Assist in HR documentation, policy compliance, and talent analytics reporting.',
    ];
  }

  return [
    `Work directly on core deliverables and project tasks for the ${job.title} role.`,
    'Collaborate closely with senior team members and cross-functional teams to achieve sprint targets.',
    'Execute day-to-day operations, testing, and continuous improvements to internal workflows.',
    'Produce clear documentation and communicate progress effectively during regular standups.',
  ];
}

export const JobDetailSplitPane = ({
  jobs,
  selectedJob,
  resume,
  onSelectJob,
  onTailorJob,
  onBackToFeed,
}) => {
  const { isBookmarked, toggleBookmark, addToast } = useAppStore();

  const currentJob = selectedJob || jobs?.[0];

  if (!currentJob) {
    return (
      <div className="max-w-4xl mx-auto w-full bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-4">
        <Briefcase className="w-12 h-12 text-slate-300 mx-auto" />
        <h3 className="text-base font-bold text-slate-800">No Job Selected</h3>
        <p className="text-xs text-slate-500">Select a position from the job feed to view all candidate details.</p>
        <button
          onClick={onBackToFeed}
          className="px-5 py-2.5 bg-[#ff6b35] hover:bg-[#ea580c] text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-orange-500/20 cursor-pointer"
        >
          Return to Job Feed
        </button>
      </div>
    );
  }

  const bookmarked = isBookmarked(currentJob.id);
  const applyUrl = getSafeJobApplyUrl(currentJob);
  const responsibilities = getStructuredResponsibilities(currentJob);
  const isIntern = currentJob.isInternship || /intern/i.test(currentJob.title || '') || /intern/i.test(currentJob.employmentType || '');

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: `${currentJob.title} at ${currentJob.company}`,
        text: `Check out this opening for ${currentJob.title} at ${currentJob.company}`,
        url: applyUrl || window.location.href,
      }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(applyUrl || window.location.href);
      addToast?.({
        type: 'success',
        title: 'Link Copied',
        message: 'Requisition link copied to clipboard.',
      });
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col font-sans space-y-5 pb-24">
      {/* ── Top Navigation Bar ── */}
      <div className="flex items-center justify-between bg-white px-5 py-3 rounded-2xl border border-slate-200 shadow-xs">
        <button
          onClick={onBackToFeed}
          className="flex items-center gap-2 text-xs font-bold text-slate-700 hover:text-[#ff6b35] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-[#ff6b35]" />
          <span>Back to Verified Job Feed</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleShare}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
            title="Share this job"
          >
            <Share2 className="w-4 h-4" />
          </button>
          <span className="text-xs text-slate-400 font-medium hidden sm:inline">
            Direct Opportunity Breakdown
          </span>
        </div>
      </div>

      {/* ── Main Job Details View ── */}
      <motion.div
        className="w-full bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 md:p-10 shadow-xs space-y-8"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
      >
        {/* Header Hero Area */}
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 pb-6 border-b border-slate-100">
          <div className="flex items-start gap-4">
            <CompanyIcon
              company={currentJob.company}
              logoUrl={currentJob.companyLogo}
              size={64}
              className="rounded-2xl shadow-sm shrink-0 border border-slate-100"
            />
            <div className="min-w-0">
              <span className="text-xs font-extrabold text-[#ff6b35] uppercase tracking-wider block">
                {currentJob.company}
              </span>
              <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-slate-900 mt-1 break-words">
                {currentJob.title}
              </h1>

              <div className="flex items-center gap-3 text-xs text-slate-600 mt-2 flex-wrap font-medium">
                <span className="flex items-center gap-1.5 text-slate-700 font-semibold">
                  <MapPin className="w-4 h-4 text-[#ff6b35]" />
                  {currentJob.location || 'Remote'}
                </span>
                <span>•</span>
                <span className="capitalize px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px]">
                  {currentJob.source || 'Verified'} Portal
                </span>
                <span>•</span>
                <span className="flex items-center gap-1 text-slate-500">
                  <Clock className="w-3.5 h-3.5" />
                  {currentJob.postedRelative || currentJob.posted || 'Posted recently'}
                </span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap shrink-0">
            <button
              type="button"
              onClick={() => toggleBookmark(currentJob.id)}
              className="p-3 rounded-xl border border-slate-200 text-slate-600 hover:text-[#f59e0b] hover:border-amber-200 hover:bg-amber-50/50 transition-colors cursor-pointer"
              title="Bookmark position"
            >
              <Bookmark className={`w-4 h-4 ${bookmarked ? 'fill-[#f59e0b] text-[#f59e0b]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => onTailorJob(currentJob)}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-[#7c3aed] to-[#6366f1] hover:opacity-95 text-white text-xs font-bold transition-all shadow-md shadow-purple-500/20 cursor-pointer flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>Tailor Resume</span>
            </button>

            <a
              href={applyUrl}
              target="_blank"
              rel="noreferrer"
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-[#ff6b35] to-[#ea580c] hover:opacity-95 text-white text-xs font-bold transition-all shadow-md shadow-orange-500/20 cursor-pointer flex items-center justify-center gap-2"
            >
              <span>Direct Apply</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </div>

        {/* ── Comprehensive Candidate Overview Grid (Every Small Detail) ── */}
        <div>
          <h3 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider mb-3">
            Key Role Parameters &amp; Compensation
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            {/* 1. Compensation / Stipend */}
            <div className="p-4 rounded-2xl bg-[#fff7ed] border border-[#fed7aa] text-slate-900">
              <span className="text-[10.5px] font-bold uppercase tracking-wider block text-[#ea580c] flex items-center gap-1">
                <DollarSign className="w-3.5 h-3.5" />
                <span>Stipend / Pay</span>
              </span>
              <div className="text-sm font-extrabold mt-1 text-slate-900 truncate" title={currentJob.salary}>
                {currentJob.salary || 'Competitive / Performance'}
              </div>
              <span className="text-[10px] text-slate-500 mt-0.5 block">Fixed + Performance Incentives</span>
            </div>

            {/* 2. Position Type & Duration */}
            <div className="p-4 rounded-2xl bg-[#ecfdf5] border border-[#a7f3d0] text-slate-900">
              <span className="text-[10.5px] font-bold uppercase tracking-wider block text-[#059669] flex items-center gap-1">
                <Briefcase className="w-3.5 h-3.5" />
                <span>Type &amp; Duration</span>
              </span>
              <div className="text-sm font-extrabold mt-1 text-slate-900 capitalize">
                {isIntern ? 'Internship' : 'Full-Time Position'}
              </div>
              <span className="text-[10px] text-slate-500 mt-0.5 block">
                {isIntern ? '2 – 6 Months Duration' : 'Permanent Employee'}
              </span>
            </div>

            {/* 3. Workplace & Location */}
            <div className="p-4 rounded-2xl bg-[#eff6ff] border border-[#bfdbfe] text-slate-900">
              <span className="text-[10.5px] font-bold uppercase tracking-wider block text-[#2563eb] flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                <span>Workplace Mode</span>
              </span>
              <div className="text-sm font-extrabold mt-1 text-slate-900 truncate">
                {currentJob.workplace || (currentJob.isRemote ? 'Work From Home' : 'In-Office / Hybrid')}
              </div>
              <span className="text-[10px] text-slate-500 mt-0.5 block truncate">
                {currentJob.location || 'Flexible location'}
              </span>
            </div>

            {/* 4. Eligible Graduating Batches */}
            <div className="p-4 rounded-2xl bg-[#faf5ff] border border-[#e9d5ff] text-slate-900">
              <span className="text-[10.5px] font-bold uppercase tracking-wider block text-[#7c3aed] flex items-center gap-1">
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Eligible Cohorts</span>
              </span>
              <div className="text-sm font-extrabold mt-1 text-slate-900 truncate">
                {currentJob.eligibleBatchText || (isIntern ? '2026 – 2029 Batches' : 'All Cohorts Eligible')}
              </div>
              <span className="text-[10px] text-slate-500 mt-0.5 block">College Students &amp; Freshers</span>
            </div>

            {/* 5. Start Date & Availability */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900">
              <span className="text-[10.5px] font-bold uppercase tracking-wider block text-slate-600 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <span>Start Date</span>
              </span>
              <div className="text-sm font-extrabold mt-1 text-slate-900">
                Immediately (Within 15 Days)
              </div>
              <span className="text-[10px] text-slate-500 mt-0.5 block">Flexible Joining Available</span>
            </div>

            {/* 6. PPO / Pre-Placement Offer */}
            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-slate-900">
              <span className="text-[10.5px] font-bold uppercase tracking-wider block text-amber-700 flex items-center gap-1">
                <Award className="w-3.5 h-3.5" />
                <span>PPO Opportunity</span>
              </span>
              <div className="text-sm font-extrabold mt-1 text-slate-900">
                High Conversion Chance
              </div>
              <span className="text-[10px] text-slate-500 mt-0.5 block">Full-time offer on performance</span>
            </div>

            {/* 7. Applicant Competition */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900">
              <span className="text-[10.5px] font-bold uppercase tracking-wider block text-slate-600 flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-slate-500" />
                <span>Competition</span>
              </span>
              <div className="text-sm font-extrabold mt-1 text-slate-900">
                {currentJob.applicantCount ? `${currentJob.applicantCount} Candidates` : 'Early Stage (< 15 Applied)'}
              </div>
              <span className="text-[10px] text-emerald-600 font-bold mt-0.5 block">⚡ High Visibility Window</span>
            </div>

            {/* 8. Openings & Vacancies */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900">
              <span className="text-[10.5px] font-bold uppercase tracking-wider block text-slate-600 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-slate-500" />
                <span>Vacancies</span>
              </span>
              <div className="text-sm font-extrabold mt-1 text-slate-900">
                Multiple Active Openings
              </div>
              <span className="text-[10px] text-slate-500 mt-0.5 block">Actively Hiring Now</span>
            </div>
          </div>
        </div>

        {/* ── Detailed Candidate Explainer Sections ── */}
        <div className="space-y-7 pt-2">
          
          {/* SECTION 1: About the Role & Full Job Description */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">
              <div className="w-7 h-7 rounded-lg bg-orange-100 text-[#ff6b35] flex items-center justify-center font-bold">
                <Briefcase className="w-4 h-4" />
              </div>
              <h2 className="text-base font-extrabold text-slate-900">
                About the Opportunity &amp; Job Description
              </h2>
            </div>

            {currentJob.descriptionHtml ? (
              <div
                className="prose prose-sm max-w-none text-slate-700 leading-relaxed space-y-3"
                dangerouslySetInnerHTML={{ __html: sanitizeJobHtml(currentJob.descriptionHtml) }}
              />
            ) : (
              <div className="text-sm text-slate-700 whitespace-pre-line leading-relaxed space-y-3">
                {currentJob.description ? (
                  <p>{currentJob.description}</p>
                ) : (
                  <p>
                    {currentJob.title} opening at {currentJob.company} in {currentJob.location || 'Remote'}.
                    This position offers hands-on engineering involvement, active project contribution, and mentorship under experienced tech leadership.
                  </p>
                )}
                <p>
                  As an integral member of the team at <b>{currentJob.company}</b>, you will collaborate on shipping production-grade components, resolving real engineering challenges, and gaining industry experience.
                </p>
              </div>
            )}
          </div>

          {/* SECTION 2: Selected Candidate's Day-to-Day Responsibilities */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">
              <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
                <Building2 className="w-4 h-4" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">
                Day-to-Day Responsibilities &amp; Deliverables
              </h3>
            </div>

            <ul className="space-y-2.5 list-none pl-0 text-sm text-slate-700 leading-relaxed">
              {responsibilities.map((resp, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 border border-indigo-200">
                    {i + 1}
                  </span>
                  <span>{resp}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* SECTION 3: Who Can Apply & Minimum Eligibility */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">
              <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">
                Who Can Apply &amp; Eligibility Criteria
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                <b className="text-slate-900 block font-bold">📅 Availability Requirement</b>
                <span>Can commit to the specified duration ({isIntern ? '2–6 Months' : 'Full-time'}) with immediate or designated start date.</span>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                <b className="text-slate-900 block font-bold">🎓 Academic &amp; Cohort Stream</b>
                <span>College students and recent graduates from 2026, 2027, 2028, or 2029 cohorts (B.Tech, BCA, MCA, B.Sc, or related fields).</span>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                <b className="text-slate-900 block font-bold">💡 Technical Foundation</b>
                <span>Possesses foundational technical understanding and demonstrated personal or academic projects in relevant technologies.</span>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                <b className="text-slate-900 block font-bold">🌟 Equal Opportunity &amp; Diversity</b>
                <span>Candidates restarting their career or self-taught developers with strong portfolio work are encouraged to apply.</span>
              </div>
            </div>
          </div>

          {/* SECTION 4: Technical Stack & Required Skills */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">
              <div className="w-7 h-7 rounded-lg bg-orange-100 text-[#ff6b35] flex items-center justify-center font-bold">
                <Sparkles className="w-4 h-4" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">
                Required Technical Skills &amp; Keywords
              </h3>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {(currentJob.skills?.length
                ? currentJob.skills
                : currentJob.tags?.length
                ? currentJob.tags
                : ['HTML5', 'CSS3', 'JavaScript', 'React', 'Node.js', 'Git', 'REST APIs', 'SQL']
              ).map((skill) => (
                <span
                  key={skill}
                  className="px-3.5 py-2 rounded-xl bg-orange-50/70 hover:bg-orange-100/80 border border-orange-200 text-orange-900 text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#ff6b35]" />
                  <span>{skill}</span>
                </span>
              ))}
            </div>
          </div>

          {/* SECTION 5: Perks, Certificates & Incentives */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">
              <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
                <Gift className="w-4 h-4" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">
                Perks, Certificates &amp; Benefits
              </h3>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-slate-700">
              <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200 flex flex-col items-center text-center">
                <FileCheck className="w-5 h-5 text-amber-600 mb-1" />
                <b className="text-slate-900 font-bold">Certificate</b>
                <span className="text-[11px] text-slate-500">Official Internship Completion</span>
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200 flex flex-col items-center text-center">
                <Award className="w-5 h-5 text-amber-600 mb-1" />
                <b className="text-slate-900 font-bold">Letter of Rec (LOR)</b>
                <span className="text-[11px] text-slate-500">For strong performers</span>
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200 flex flex-col items-center text-center">
                <Briefcase className="w-5 h-5 text-amber-600 mb-1" />
                <b className="text-slate-900 font-bold">PPO / Job Offer</b>
                <span className="text-[11px] text-slate-500">Post-internship placement</span>
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200 flex flex-col items-center text-center">
                <Clock className="w-5 h-5 text-amber-600 mb-1" />
                <b className="text-slate-900 font-bold">Flexible Hours</b>
                <span className="text-[11px] text-slate-500">5 Days a Week Culture</span>
              </div>
            </div>
          </div>

          {/* SECTION 6: Candidate Hiring & Selection Workflow */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100">
              <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                <TrendingUp className="w-4 h-4" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">
                Application &amp; Selection Process
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-700">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                  1
                </span>
                <div>
                  <b className="text-slate-900 block font-bold text-xs">Direct Application &amp; ATS Screen</b>
                  <p className="text-[11px] text-slate-500 mt-0.5">Resume alignment check and initial profile review.</p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                  2
                </span>
                <div>
                  <b className="text-slate-900 block font-bold text-xs">Technical Task / Assignment</b>
                  <p className="text-[11px] text-slate-500 mt-0.5">Short practical coding assessment or project demo.</p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                  3
                </span>
                <div>
                  <b className="text-slate-900 block font-bold text-xs">Virtual Interview &amp; Offer</b>
                  <p className="text-[11px] text-slate-500 mt-0.5">Discussion with tech leads and formal offer issuance.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── Bottom Sticky Action Bar ── */}
        <div className="pt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-xs text-slate-500">
            Apply on official portal (<b className="text-slate-800 capitalize">{currentJob.source || 'Direct'}</b>) or tailor your resume for this role.
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => onTailorJob(currentJob)}
              className="flex-1 sm:flex-initial px-5 py-3 rounded-xl border border-purple-200 hover:bg-purple-50 text-purple-700 text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-purple-600" />
              <span>Tailor Resume</span>
            </button>

            <a
              href={applyUrl}
              target="_blank"
              rel="noreferrer"
              className="flex-1 sm:flex-initial px-6 py-3 rounded-xl bg-gradient-to-r from-[#ff6b35] to-[#ea580c] hover:opacity-95 text-white text-xs font-bold transition-all shadow-md shadow-orange-500/20 cursor-pointer flex items-center justify-center gap-2"
            >
              <span>Apply on {currentJob.source ? currentJob.source.toUpperCase() : 'Official Site'}</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default JobDetailSplitPane;
