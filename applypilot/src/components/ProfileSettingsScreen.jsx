import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  User,
  Save,
  Briefcase,
  Globe,
  Sparkles,
  Download,
  CheckCircle2,
  AlertCircle,
  Plus,
  X,
  Camera,
  UploadCloud,
  FileText,
  GraduationCap,
  Building2,
  MapPin,
  Mail,
  Phone,
  ExternalLink,
  ShieldCheck,
  RefreshCw,
  Search,
  Check,
  ArrowRight,
  Layers,
  Award,
  Clock,
  LogOut,
} from 'lucide-react';
import './DribbbleDashboard.css';
import { useAuth } from '../context/AuthContext';
import { useAppStore } from '../store/appStore';

export const ProfileSettingsScreen = ({
  resume,
  onUpdateResume,
  settings,
  onUpdateSettings,
}) => {
  const { user, token, updateProfile, logout } = useAuth();
  const { addToast, setSearchParams, setClientScreen } = useAppStore();

  // Avatar State
  const avatarInputRef = useRef(null);
  const [avatar, setAvatar] = useState(user?.avatar || '');

  // 1. Identity & Personal Details
  const [candidateName, setCandidateName] = useState(user?.name || resume?.name || '');
  const [candidateEmail, setCandidateEmail] = useState(user?.email || resume?.contact?.email || '');
  const [candidatePhone, setCandidatePhone] = useState(user?.phone || resume?.contact?.phone || '');
  const [candidateLocation, setCandidateLocation] = useState(user?.location || resume?.contact?.location || '');
  const [targetCountry, setTargetCountry] = useState(user?.targetCountry || user?.preferences?.targetCountry || 'India');
  const [headline, setHeadline] = useState(user?.headline || user?.bio || resume?.summary || '');

  // 2. Career Focus & Target Roles
  const [targetRole, setTargetRole] = useState(user?.roleTitle || user?.targetRole || resume?.targetRole || 'Software Engineer');
  const [secondaryRoles, setSecondaryRoles] = useState(user?.secondaryRoles || 'Frontend Developer, Full Stack Engineer');
  const [jobType, setJobType] = useState(user?.preferences?.jobType || 'Internship');
  const [workplaceMode, setWorkplaceMode] = useState(user?.preferences?.workplaceType || 'All');
  const [expectedSalary, setExpectedSalary] = useState(user?.expectedSalary || '');

  // 3. Academic & Cohort Details
  const [college, setCollege] = useState(user?.college || resume?.education?.[0]?.institution || '');
  const [degree, setDegree] = useState(user?.degree || resume?.education?.[0]?.degree || '');
  const [gradBatch, setGradBatch] = useState(user?.gradBatch || user?.preferences?.graduationBatch || user?.preferences?.defaultBatch || '2026');

  // 4. Work Authorization
  const [workAuth, setWorkAuth] = useState(user?.workAuthorization || 'Citizen');

  // 5. Portfolio & Social Links
  const [linkedinUrl, setLinkedinUrl] = useState(user?.linkedin || resume?.contact?.linkedin || '');
  const [githubUrl, setGithubUrl] = useState(user?.github || resume?.contact?.github || '');
  const [portfolioUrl, setPortfolioUrl] = useState(user?.portfolio || resume?.contact?.portfolio || '');

  // 6. Technical Skills
  const [skills, setSkills] = useState(
    resume?.skills?.length
      ? resume.skills
      : (user?.skills?.length ? user.skills : ['JavaScript', 'React', 'Node.js', 'Python', 'Git', 'SQL'])
  );
  const [newSkill, setNewSkill] = useState('');

  // 7. Resume Document Management & Live Parse State
  const resumeFileInputRef = useRef(null);
  const [isUploadingResume, setIsUploadingResume] = useState(false);
  const [uploadedResumeName, setUploadedResumeName] = useState(
    user?.savedResume?.fileName || user?.savedResume?.name || (resume?.name ? `${resume.name}_Resume.pdf` : 'Candidate_Resume.pdf')
  );
  const [resumeLastUpdated, setResumeLastUpdated] = useState(
    user?.savedResume?.updatedAt || (user?.updated_at ? new Date(user.updated_at).toLocaleDateString() : 'Active')
  );
  const [isDragOver, setIsDragOver] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccessNotice, setSaveSuccessNotice] = useState(false);

  // Sync user updates into local state when user prop changes
  useEffect(() => {
    if (user) {
      if (user.avatar) setAvatar(user.avatar);
      if (user.name) setCandidateName(user.name);
      if (user.email) setCandidateEmail(user.email);
      if (user.phone) setCandidatePhone(user.phone);
      if (user.location) setCandidateLocation(user.location);
      if (user.targetCountry || user.preferences?.targetCountry) {
        setTargetCountry(user.targetCountry || user.preferences?.targetCountry);
      }
      if (user.roleTitle || user.targetRole) {
        setTargetRole(user.roleTitle || user.targetRole);
      }
      if (user.secondaryRoles) setSecondaryRoles(user.secondaryRoles);
      if (user.bio || user.headline) setHeadline(user.bio || user.headline);
      if (user.college) setCollege(user.college);
      if (user.degree) setDegree(user.degree);
      if (user.gradBatch || user.preferences?.graduationBatch || user.preferences?.defaultBatch) {
        setGradBatch(user.gradBatch || user.preferences?.graduationBatch || user.preferences?.defaultBatch);
      }
      if (user.workAuthorization) setWorkAuth(user.workAuthorization);
      if (user.expectedSalary) setExpectedSalary(user.expectedSalary);
      if (user.linkedin) setLinkedinUrl(user.linkedin);
      if (user.github) setGithubUrl(user.github);
      if (user.portfolio) setPortfolioUrl(user.portfolio);
      if (user.preferences?.jobType) setJobType(user.preferences.jobType);
      if (user.preferences?.workplaceType) setWorkplaceMode(user.preferences.workplaceType);
      if (user.savedResume?.fileName) setUploadedResumeName(user.savedResume.fileName);
      if (user.skills?.length && (!skills || skills.length === 0)) setSkills(user.skills);
    }
  }, [user]);

  // Profile strength score
  const filledFieldsCount = [
    candidateName,
    candidateEmail,
    candidatePhone,
    candidateLocation,
    targetRole,
    headline,
    college,
    degree,
    gradBatch,
    skills.length >= 3,
    linkedinUrl || githubUrl,
  ].filter(Boolean).length;
  const profileStrength = Math.round((filledFieldsCount / 11) * 100);

  // Avatar Handler
  const handleAvatarFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const minDim = Math.min(img.width, img.height);
          const sx = (img.width - minDim) / 2;
          const sy = (img.height - minDim) / 2;
          ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, 256, 256);
          const dataUrl = canvas.toDataURL('image/webp', 0.88);
          setAvatar(dataUrl);
          if (updateProfile) {
            updateProfile({ avatar: dataUrl });
          }
          addToast({
            type: 'success',
            title: 'Avatar Updated',
            message: 'Your profile picture has been saved.',
          });
        }
      };
      img.src = ev.target?.result;
    };
    reader.readAsDataURL(file);
  };

  // Skill Handlers
  const handleAddSkill = (e) => {
    if (e) e.preventDefault();
    const s = newSkill.trim();
    if (s && !skills.includes(s)) {
      setSkills([...skills, s]);
      setNewSkill('');
    }
  };

  const handleRemoveSkill = (skillToRemove) => {
    setSkills(skills.filter((s) => s !== skillToRemove));
  };

  const addSuggestedSkill = (s) => {
    if (!skills.includes(s)) {
      setSkills([...skills, s]);
    }
  };

  // Resume File Upload & Extraction Handler
  const processResumeFile = async (file) => {
    if (!file) return;
    setIsUploadingResume(true);
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const base64Data = e.target?.result;
          const res = await fetch('/api/resume/parse', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              fileData: base64Data,
              fileName: file.name,
              mimeType: file.type || 'application/pdf',
            }),
          });

          const data = await res.json();
          if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to parse resume document.');
          }

          const parsed = data.resume || data;

          // Helper for canonicalizing skill names
          const normalizeSkillBadge = (s) => {
            if (!s || typeof s !== 'string') return '';
            const trimmed = s.trim();
            const lower = trimmed.toLowerCase();
            const skillMap = {
              'c++': 'C++',
              'c#': 'C#',
              javascript: 'JavaScript',
              typescript: 'TypeScript',
              python: 'Python',
              java: 'Java',
              golang: 'Go',
              rust: 'Rust',
              php: 'PHP',
              ruby: 'Ruby',
              swift: 'Swift',
              kotlin: 'Kotlin',
              html: 'HTML',
              css: 'CSS',
              react: 'React',
              reactjs: 'React',
              'react.js': 'React',
              vue: 'Vue.js',
              vuejs: 'Vue.js',
              'vue.js': 'Vue.js',
              angular: 'Angular',
              'node.js': 'Node.js',
              nodejs: 'Node.js',
              node: 'Node.js',
              'express.js': 'Express',
              express: 'Express',
              'next.js': 'Next.js',
              nextjs: 'Next.js',
              'tailwind css': 'Tailwind CSS',
              tailwindcss: 'Tailwind CSS',
              tailwind: 'Tailwind CSS',
              docker: 'Docker',
              kubernetes: 'Kubernetes',
              git: 'Git',
              sql: 'SQL',
              postgresql: 'PostgreSQL',
              postgres: 'PostgreSQL',
              mysql: 'MySQL',
              mongodb: 'MongoDB',
              redis: 'Redis',
              aws: 'AWS',
              gcp: 'GCP',
              azure: 'Azure',
              graphql: 'GraphQL',
              linux: 'Linux',
            };
            return skillMap[lower] || (trimmed.charAt(0).toUpperCase() + trimmed.slice(1));
          };

          // 1. Target Role Detection
          const detectedRole = parsed.roleTitle || parsed.title || parsed.targetRole || parsed.target_roles?.[0] || targetRole;
          if (detectedRole) setTargetRole(detectedRole);

          // 2. Candidate Name
          const detectedName = parsed.name || parsed.fullName || candidateName;
          if (detectedName && detectedName !== 'Candidate') setCandidateName(detectedName);

          // 3. Contact Info
          const detectedEmail = parsed.contact?.email || parsed.email || candidateEmail;
          if (detectedEmail) setCandidateEmail(detectedEmail);
          const detectedPhone = parsed.contact?.phone || parsed.phone || candidatePhone;
          if (detectedPhone) setCandidatePhone(detectedPhone);
          const detectedLoc = parsed.contact?.location || parsed.location || candidateLocation;
          if (detectedLoc) setCandidateLocation(detectedLoc);

          // 4. Links
          const detectedLinkedin = parsed.contact?.linkedin || parsed.linkedin || linkedinUrl;
          if (detectedLinkedin) setLinkedinUrl(detectedLinkedin);
          const detectedGithub = parsed.contact?.github || parsed.github || githubUrl;
          if (detectedGithub) setGithubUrl(detectedGithub);
          const detectedPortfolio = parsed.contact?.portfolio || parsed.portfolio || portfolioUrl;
          if (detectedPortfolio) setPortfolioUrl(detectedPortfolio);

          // 5. Academics
          const firstEdu = parsed.education?.[0];
          const detectedCollege = firstEdu?.institution || firstEdu?.school || parsed.college || college;
          if (detectedCollege) setCollege(detectedCollege);
          const detectedDegree = firstEdu?.degree || parsed.degree || degree;
          if (detectedDegree) setDegree(detectedDegree);

          // 6. Cohort Detection (2026-2029)
          let detectedBatch = parsed.gradBatch || parsed.graduationBatch || gradBatch;
          if (!parsed.gradBatch && !parsed.graduationBatch) {
            const eduStr = JSON.stringify(parsed.education || []).toLowerCase();
            const batchMatch = eduStr.match(/\b(202[6-9]|2030)\b/);
            if (batchMatch) {
              detectedBatch = batchMatch[1];
            }
          }
          if (detectedBatch) setGradBatch(detectedBatch);

          // 7. Job Type heuristic
          let detectedJobType = jobType;
          if (['2027', '2028', '2029'].includes(detectedBatch) || /intern/i.test(detectedRole)) {
            detectedJobType = 'Internship';
            setJobType('Internship');
          } else {
            detectedJobType = 'Full Time';
            setJobType('Full Time');
          }

          // 8. Summary / Headline
          const detectedSummary = parsed.summary || headline;
          if (detectedSummary) setHeadline(detectedSummary);

          // 9. Clean & Deduplicate Skills with proper casing
          const skillsMap = new Map();
          const rawSkills = Array.isArray(parsed.skills)
            ? parsed.skills.map((s) => (typeof s === 'string' ? s : s?.name)).filter(Boolean)
            : [];
          [...skills, ...rawSkills].forEach((s) => {
            const normalized = normalizeSkillBadge(s);
            if (normalized && !skillsMap.has(normalized.toLowerCase())) {
              skillsMap.set(normalized.toLowerCase(), normalized);
            }
          });
          const cleanSkillsList = Array.from(skillsMap.values());
          if (cleanSkillsList.length > 0) setSkills(cleanSkillsList);

          const nowTimestamp = new Date().toLocaleString();
          setUploadedResumeName(file.name);
          setResumeLastUpdated(nowTimestamp);

          // Synchronize to Resume Studio and Auth Profile
          const enhancedResumePayload = {
            ...parsed,
            fileName: file.name,
            updatedAt: nowTimestamp,
            name: detectedName,
            title: detectedRole,
            targetRole: detectedRole,
            skills: cleanSkillsList,
            college: detectedCollege,
            degree: detectedDegree,
            gradBatch: detectedBatch,
            contact: {
              email: detectedEmail,
              phone: detectedPhone,
              location: detectedLoc,
              linkedin: detectedLinkedin,
              github: detectedGithub,
              portfolio: detectedPortfolio,
            },
          };

          if (onUpdateResume) {
            onUpdateResume(enhancedResumePayload);
          }

          if (updateProfile) {
            await updateProfile({
              savedResume: enhancedResumePayload,
              roleTitle: detectedRole,
              targetRole: detectedRole,
              name: detectedName,
              email: detectedEmail,
              phone: detectedPhone,
              location: detectedLoc,
              linkedin: detectedLinkedin,
              github: detectedGithub,
              portfolio: detectedPortfolio,
              headline: detectedSummary,
              bio: detectedSummary,
              skills: cleanSkillsList,
              gradBatch: detectedBatch,
              college: detectedCollege,
              degree: detectedDegree,
              preferences: {
                ...(user?.preferences || {}),
                targetRole: detectedRole,
                defaultLocation: detectedLoc,
                defaultBatch: detectedBatch,
                graduationBatch: detectedBatch,
                jobType: detectedJobType,
              },
            });
          }

          addToast({
            type: 'success',
            title: 'Resume Parsed & Synced!',
            message: `Extracted details from "${file.name}". Candidate profile and matching defaults have been updated.`,
          });
        } catch (err) {
          addToast({
            type: 'error',
            title: 'Resume Parse Failed',
            message: err.message || 'Could not parse document. You can still fill fields manually.',
          });
        } finally {
          setIsUploadingResume(false);
        }
      };
      reader.readAsDataURL(file);
    } catch (e) {
      setIsUploadingResume(false);
      addToast({
        type: 'error',
        title: 'File Read Error',
        message: e.message || 'Unable to read the resume file.',
      });
    }
  };

  const handleDropResume = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) processResumeFile(file);
  };

  // Save All Candidate Profile Changes
  const handleSaveAll = async () => {
    setIsSaving(true);
    try {
      const updatedUserPayload = {
        name: candidateName,
        email: candidateEmail,
        phone: candidatePhone,
        location: candidateLocation,
        targetCountry,
        roleTitle: targetRole,
        targetRole,
        secondaryRoles,
        avatar: avatar || user?.avatar,
        headline,
        bio: headline,
        college,
        degree,
        gradBatch,
        workAuthorization: workAuth,
        expectedSalary,
        linkedin: linkedinUrl,
        github: githubUrl,
        portfolio: portfolioUrl,
        skills,
        preferences: {
          ...(user?.preferences || {}),
          targetRole,
          defaultLocation: candidateLocation,
          targetCountry,
          defaultBatch: gradBatch,
          graduationBatch: gradBatch,
          jobType,
          workplaceType: workplaceMode,
        },
      };

      if (updateProfile) {
        await updateProfile(updatedUserPayload);
      }

      if (onUpdateResume) {
        onUpdateResume({
          ...(resume || {}),
          name: candidateName,
          targetRole,
          title: targetRole,
          skills,
          contact: {
            ...(resume?.contact || {}),
            email: candidateEmail,
            phone: candidatePhone,
            location: candidateLocation,
            linkedin: linkedinUrl,
            github: githubUrl,
            portfolio: portfolioUrl,
          },
        });
      }

      setSaveSuccessNotice(true);
      setTimeout(() => setSaveSuccessNotice(false), 4000);

      addToast({
        title: 'Candidate Profile Saved',
        message: 'Your profile, verified credentials, and search defaults are fully updated.',
        type: 'success',
      });
    } catch (err) {
      addToast({
        title: 'Save Failed',
        message: err.message || 'Could not save profile changes.',
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportData = async () => {
    try {
      const exportObject = {
        profile: {
          name: candidateName,
          email: candidateEmail,
          phone: candidatePhone,
          location: candidateLocation,
          targetCountry,
          targetRole,
          secondaryRoles,
          headline,
          college,
          degree,
          gradBatch,
          workAuthorization: workAuth,
          expectedSalary,
          links: { linkedin: linkedinUrl, github: githubUrl, portfolio: portfolioUrl },
          skills,
        },
        uploadedResume: {
          fileName: uploadedResumeName,
          lastUpdated: resumeLastUpdated,
          rawResume: resume || user?.savedResume,
        },
        exportDate: new Date().toISOString(),
      };
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(exportObject, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', `applypilot_candidate_${(candidateName || 'profile').toLowerCase().replace(/\s+/g, '_')}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    } catch (err) {
      addToast({ title: 'Export failed', message: err.message || 'Could not export profile data.', type: 'error' });
    }
  };

  const chipThemes = ['chip-violet', 'chip-blue', 'chip-emerald', 'chip-orange', 'chip-amber', 'chip-cyan'];

  return (
    <div className="dribbble-dashboard">
      <div className="dribbble-container">
        {/* ── 1. Hero Welcome Header (SheKunj Vibrant Accent) ── */}
        <motion.div
          className="dribbble-hero"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="dribbble-hero-left">
            <div
              className="dribbble-hero-avatar-wrap group cursor-pointer"
              onClick={() => avatarInputRef.current?.click()}
              title="Click to change profile picture"
            >
              {avatar || user?.avatar ? (
                <img
                  src={avatar || user?.avatar}
                  alt={candidateName || 'Candidate'}
                  className="dribbble-hero-avatar group-hover:scale-105 transition-transform"
                />
              ) : (
                <div className="dribbble-hero-avatar-fallback">
                  {(candidateName || 'A').trim().charAt(0).toUpperCase()}
                </div>
              )}
              <div className="dribbble-hero-status-dot" title="Truth Anchor Verified & Active" />
              <div className="absolute inset-0 bg-black/40 rounded-[22px] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <Camera className="w-6 h-6 text-white" />
              </div>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarFile}
                className="hidden"
              />
            </div>

            <div className="dribbble-hero-titles">
              <div className="flex items-center gap-2 flex-wrap">
                <h1>{candidateName || 'Candidate Profile'}</h1>
                <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5 shadow-xs">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Truth Anchor Verified
                </span>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-violet-50 text-violet-700 border border-violet-200">
                  Class of {gradBatch}
                </span>
              </div>
              <p>
                {headline || `Targeting ${targetRole} positions across ${targetCountry} & Global ecosystems.`}
              </p>
            </div>
          </div>

          <div className="dribbble-hero-actions">
            {/* Quick Profile Strength Meter */}
            <div className="hidden lg:flex flex-col items-end mr-2 text-right">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                <Award className="w-3.5 h-3.5 text-orange-500" />
                <span>Profile Match Ready</span>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <div className="w-28 h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-orange-500 to-violet-600 transition-all duration-500"
                    style={{ width: `${profileStrength}%` }}
                  />
                </div>
                <span className="text-xs font-extrabold text-orange-600">{profileStrength}%</span>
              </div>
            </div>

            <button
              id="profile-logout-btn"
              type="button"
              onClick={logout}
              className="dribbble-btn-secondary !border-rose-200 !text-rose-600 hover:!bg-rose-50"
              title="Sign out of ApplyPilot"
            >
              <LogOut className="w-4 h-4 text-rose-600" />
              <span>Log Out</span>
            </button>

            <button
              onClick={handleExportData}
              className="dribbble-btn-secondary"
              title="Export Full Profile as JSON"
            >
              <Download className="w-4 h-4 text-slate-600" />
              <span>Export JSON</span>
            </button>

            <button
              id="settings-save-btn"
              onClick={handleSaveAll}
              disabled={isSaving}
              className="dribbble-btn-primary"
            >
              {isSaving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : saveSuccessNotice ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Saved!</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Save Profile</span>
                </>
              )}
            </button>
          </div>
        </motion.div>

        {/* ── 2. Top Active Resume Studio Card ── */}
        <motion.div
          className="dribbble-card"
          style={{
            background: 'linear-gradient(135deg, #ffffff 0%, #fffdfa 60%, #faf5ff 100%)',
            borderColor: 'rgba(254, 215, 170, 0.6)',
          }}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.08 }}
        >
          <div className="dribbble-card-header">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="dribbble-card-title">Active Master Resume &amp; Document</h3>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-orange-100 text-orange-700">
                  Auto-Syncs Discovery Feed
                </span>
              </div>
              <p className="dribbble-card-subtitle">
                Upload or replace your resume document at any time. We extract your verified credentials with zero hallucination.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={resumeFileInputRef}
                type="file"
                accept=".pdf,.docx,.tex,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) => processResumeFile(e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => resumeFileInputRef.current?.click()}
                disabled={isUploadingResume}
                className="dribbble-btn-secondary"
              >
                {isUploadingResume ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-orange-600" />
                    <span>Parsing Document...</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-4 h-4 text-orange-600" />
                    <span>Upload New Resume</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
            {/* Active Resume Visual Card */}
            <div className="md:col-span-2 flex items-center gap-4 p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-orange-500/10 to-violet-500/10 text-orange-600 flex items-center justify-center shrink-0 border border-orange-200">
                <FileText className="w-7 h-7" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-base font-extrabold text-slate-800 truncate" title={uploadedResumeName}>
                    {uploadedResumeName}
                  </h4>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700 shrink-0">
                    ATS VERIFIED
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-600 mt-1 flex-wrap">
                  <span>Role: <b className="text-slate-800">{targetRole}</b></span>
                  <span>•</span>
                  <span>Cohort: <b className="text-violet-700 font-bold">{gradBatch}</b></span>
                  <span>•</span>
                  <span><b className="text-orange-600 font-bold">{skills.length}</b> Skills Indexed</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-1.5 flex items-center gap-1.5">
                  <Clock className="w-3 h-3 text-slate-400" />
                  <span>Last synced: {resumeLastUpdated}</span>
                </div>
              </div>
            </div>

            {/* Quick Drag & Drop Box */}
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDropResume}
              onClick={() => resumeFileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
                isDragOver ? 'border-[#ff6b35] bg-orange-50/60 scale-[0.98]' : 'border-slate-300 hover:border-orange-400 hover:bg-orange-50/30'
              }`}
            >
              <UploadCloud className={`w-6 h-6 mb-1.5 ${isDragOver ? 'text-[#ff6b35]' : 'text-slate-400'}`} />
              <span className="text-xs font-bold text-slate-700">Drop updated resume here</span>
              <span className="text-[11px] text-slate-400 mt-0.5">PDF, DOCX, TXT up to 10MB</span>
            </div>
          </div>
        </motion.div>

        {/* ── 3. Candidate Profile Detailed Cards Grid ── */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

          {/* CARD 1: Identity & Professional Headline (Violet Theme) */}
          <motion.div
            className="dribbble-card"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.12 }}
          >
            <div className="dribbble-card-header">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center font-bold">
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="dribbble-card-title">Candidate Identity</h3>
                  <p className="dribbble-card-subtitle">Personal and account identification details</p>
                </div>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Full Legal Name</label>
                <input
                  type="text"
                  value={candidateName}
                  onChange={(e) => setCandidateName(e.target.value)}
                  className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-[#7c3aed] focus:ring-2 focus:ring-violet-500/15 text-slate-800 transition-all font-semibold"
                  placeholder="e.g. Nikhil Singh"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Account / Login Email</label>
                <div className="relative">
                  <input
                    type="email"
                    value={candidateEmail}
                    readOnly
                    className="w-full p-3 bg-slate-100 border border-slate-200 rounded-xl text-slate-500 cursor-not-allowed outline-none font-medium pr-10"
                  />
                  <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5" />
                </div>
                <span className="text-[11px] text-slate-400 mt-1 block">Account authentication email is secured.</span>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Professional Headline / Bio</label>
                <textarea
                  rows={3}
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-[#7c3aed] focus:ring-2 focus:ring-violet-500/15 text-slate-800 resize-none transition-all"
                  placeholder="Brief summary of your professional background, tech stacks, and career trajectory..."
                />
              </div>
            </div>
          </motion.div>

          {/* CARD 2: Career Matching & Target Roles (Sunset Orange Theme) */}
          <motion.div
            className="dribbble-card"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.16 }}
          >
            <div className="dribbble-card-header">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center font-bold">
                  <Briefcase className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="dribbble-card-title">Career Focus &amp; Matching</h3>
                  <p className="dribbble-card-subtitle">Powers live scraper feeds and auto-matching</p>
                </div>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Primary Target Role</label>
                <div className="relative">
                  <input
                    type="text"
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-[#ff6b35] focus:ring-2 focus:ring-orange-500/15 text-slate-800 transition-all font-semibold pl-10"
                    placeholder="e.g. Software Engineer, Frontend Engineer"
                  />
                  <Search className="w-4 h-4 text-orange-500 absolute left-3.5 top-3.5" />
                </div>
                <span className="text-[11px] text-slate-400 mt-1 block">Default keyword across LinkedIn and your 15 verified job portals.</span>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Secondary / Related Roles</label>
                <input
                  type="text"
                  value={secondaryRoles}
                  onChange={(e) => setSecondaryRoles(e.target.value)}
                  className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-[#ff6b35] focus:ring-2 focus:ring-orange-500/15 text-slate-800 transition-all"
                  placeholder="e.g. Full Stack Developer, AI/ML Intern, Systems Engineer"
                />
              </div>

              {/* Job Type Selector Pills */}
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Target Job Type</label>
                <div className="grid grid-cols-3 gap-2">
                  {['Internship', 'Full Time', 'Contract'].map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setJobType(type)}
                      className={`py-2 px-3 rounded-xl font-bold text-xs transition-all cursor-pointer border ${
                        jobType === type
                          ? 'bg-[#ff6b35] text-white border-[#ff6b35] shadow-sm shadow-orange-500/30'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              {/* Workplace Mode Selector Pills */}
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Workplace Mode</label>
                <div className="grid grid-cols-4 gap-2">
                  {['All', 'Remote', 'Hybrid', 'Onsite'].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setWorkplaceMode(mode)}
                      className={`py-2 px-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer border ${
                        workplaceMode === mode
                          ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Expected Compensation / Stipend</label>
                <input
                  type="text"
                  value={expectedSalary}
                  onChange={(e) => setExpectedSalary(e.target.value)}
                  className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-[#ff6b35] focus:ring-2 focus:ring-orange-500/15 text-slate-800 transition-all"
                  placeholder="e.g. ₹35,000/month or SEK 38,000/month or $85,000/yr"
                />
              </div>
            </div>
          </motion.div>

          {/* CARD 3: Academics & Cohorts (Emerald Mint Theme) */}
          <motion.div
            className="dribbble-card"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.20 }}
          >
            <div className="dribbble-card-header">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="dribbble-card-title">Academics &amp; Cohort</h3>
                  <p className="dribbble-card-subtitle">Early-career and graduating cohort verification</p>
                </div>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">College / University</label>
                <div className="relative">
                  <input
                    type="text"
                    value={college}
                    onChange={(e) => setCollege(e.target.value)}
                    className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 text-slate-800 transition-all pl-10"
                    placeholder="e.g. Indian Institute of Technology, KTH Royal Institute"
                  />
                  <Building2 className="w-4 h-4 text-emerald-600 absolute left-3.5 top-3.5" />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Degree &amp; Major</label>
                <input
                  type="text"
                  value={degree}
                  onChange={(e) => setDegree(e.target.value)}
                  className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 text-slate-800 transition-all"
                  placeholder="e.g. B.Tech Computer Science, MS Software Engineering"
                />
              </div>

              {/* Modernized Graduating Batch Selector Pills */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-bold text-slate-700">Graduating Batch (Cohort)</label>
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                    Active Filter: Class of {gradBatch}
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {['2026', '2027', '2028', '2029', 'Alumni'].map((cohort) => (
                    <button
                      key={cohort}
                      type="button"
                      onClick={() => setGradBatch(cohort)}
                      className={`py-2 px-2 rounded-xl font-bold text-xs transition-all cursor-pointer border text-center ${
                        gradBatch === cohort
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-600/30'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {cohort}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Work Authorization &amp; Visa Status</label>
                <select
                  value={workAuth}
                  onChange={(e) => setWorkAuth(e.target.value)}
                  className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-emerald-500 text-slate-800 transition-all font-medium"
                >
                  <option value="Citizen">Citizen (No visa sponsorship required)</option>
                  <option value="Permanent Resident">Permanent Resident / PR / Green Card</option>
                  <option value="Needs Sponsorship">Requires Visa Sponsorship (Work Permit / EU Blue Card / H-1B)</option>
                  <option value="Student Eligible">Student Visa / CPT / OPT / Internship Authorized</option>
                  <option value="Open to Relocation">Open to Relocation Worldwide</option>
                </select>
              </div>
            </div>
          </motion.div>

          {/* CARD 4: Regional Mobility & Locations (Sky Blue Theme) */}
          <motion.div
            className="dribbble-card"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.24 }}
          >
            <div className="dribbble-card-header">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="dribbble-card-title">Contact &amp; Target Locations</h3>
                  <p className="dribbble-card-subtitle">Global job targeting and regional discovery</p>
                </div>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-slate-700 block mb-1.5">Phone Number</label>
                  <div className="relative">
                    <input
                      type="tel"
                      value={candidatePhone}
                      onChange={(e) => setCandidatePhone(e.target.value)}
                      className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 text-slate-800 transition-all pl-10"
                      placeholder="e.g. +91 98765 43210"
                    />
                    <Phone className="w-4 h-4 text-blue-500 absolute left-3.5 top-3.5" />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1.5">Current City / Base</label>
                  <div className="relative">
                    <input
                      type="text"
                      value={candidateLocation}
                      onChange={(e) => setCandidateLocation(e.target.value)}
                      className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 text-slate-800 transition-all pl-10"
                      placeholder="e.g. Bengaluru, Stockholm, Berlin"
                    />
                    <MapPin className="w-4 h-4 text-blue-500 absolute left-3.5 top-3.5" />
                  </div>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Preferred Target Country / Region</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'India', label: 'India' },
                    { id: 'Sweden', label: 'Sweden' },
                    { id: 'Europe', label: 'Europe (EU)' },
                    { id: 'USA', label: 'USA & Canada' },
                    { id: 'Worldwide', label: 'Remote Global' },
                  ].map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => setTargetCountry(loc.id)}
                      className={`py-2.5 px-3 rounded-xl font-bold text-xs transition-all cursor-pointer border text-center ${
                        targetCountry === loc.id
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-600/30'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {loc.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-slate-400 mt-2 block">
                  Select Sweden, Europe, or India to steer real-time regional scrapers directly to those hubs.
                </span>
              </div>
            </div>
          </motion.div>

          {/* CARD 5: Professional Portfolios & Links (Warm Gold Theme) */}
          <motion.div
            className="dribbble-card"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.28 }}
          >
            <div className="dribbble-card-header">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="dribbble-card-title">Portfolios &amp; Links</h3>
                  <p className="dribbble-card-subtitle">Public candidate profiles and project links</p>
                </div>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-bold text-slate-700">LinkedIn Profile URL</label>
                  {linkedinUrl && (
                    <a
                      href={linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-blue-600 hover:underline flex items-center gap-1"
                    >
                      <span>Preview</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <input
                  type="url"
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-amber-500 focus:ring-2 focus:ring-amber-500/15 text-slate-800 transition-all"
                  placeholder="https://linkedin.com/in/username"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-bold text-slate-700">GitHub Profile URL</label>
                  {githubUrl && (
                    <a
                      href={githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-slate-800 hover:underline flex items-center gap-1"
                    >
                      <span>Preview</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <input
                  type="url"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-amber-500 focus:ring-2 focus:ring-amber-500/15 text-slate-800 transition-all"
                  placeholder="https://github.com/username"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-bold text-slate-700">Portfolio / Demo Website</label>
                  {portfolioUrl && (
                    <a
                      href={portfolioUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-amber-600 hover:underline flex items-center gap-1"
                    >
                      <span>Preview</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <input
                  type="url"
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-amber-500 focus:ring-2 focus:ring-amber-500/15 text-slate-800 transition-all"
                  placeholder="https://yourportfolio.dev"
                />
              </div>
            </div>
          </motion.div>

          {/* CARD 6: Core Technical Skills Tag Studio (Multi-Color Chips) */}
          <motion.div
            className="dribbble-card md:col-span-2"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.32 }}
          >
            <div className="dribbble-card-header">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center font-bold">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="dribbble-card-title">
                    Verified Core Competencies ({skills.length})
                  </h3>
                  <p className="dribbble-card-subtitle">
                    Extracted from resume &amp; used for ATS keyword alignment
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {/* Vibrant Skill Chips Cloud */}
              <div className="dribbble-skill-cloud">
                {skills.map((skill, idx) => {
                  const themeClass = chipThemes[idx % chipThemes.length];
                  return (
                    <span
                      key={skill}
                      className={`dribbble-skill-pill ${themeClass} inline-flex items-center gap-1.5 font-bold cursor-default`}
                    >
                      <span>{skill}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveSkill(skill)}
                        className="hover:text-red-600 cursor-pointer p-0.5 rounded-full hover:bg-black/5 transition-colors"
                        title={`Remove ${skill}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>

              {/* Add New Skill Input */}
              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={newSkill}
                    onChange={(e) => setNewSkill(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddSkill(e);
                    }}
                    placeholder="Add specific skill (e.g. Next.js, Docker, Kubernetes, GraphQL)..."
                    className="w-full p-3 bg-slate-50/80 border border-slate-200 rounded-xl outline-none focus:bg-white focus:border-[#ff6b35] focus:ring-2 focus:ring-orange-500/15 text-slate-800 text-xs transition-all font-medium pl-10"
                  />
                  <Plus className="w-4 h-4 text-orange-500 absolute left-3.5 top-3.5" />
                </div>
                <button
                  type="button"
                  onClick={handleAddSkill}
                  className="dribbble-btn-secondary shrink-0 justify-center"
                >
                  <Plus className="w-4 h-4 text-orange-600" />
                  <span>Add Skill</span>
                </button>
              </div>

              {/* Suggested Skills Quick Add */}
              <div className="pt-2 border-t border-slate-100 flex items-center gap-2 flex-wrap text-xs">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Quick Add:</span>
                {['React', 'TypeScript', 'Node.js', 'Python', 'FastAPI', 'Docker', 'AWS', 'Next.js', 'PostgreSQL'].map((suggested) => {
                  const alreadyAdded = skills.includes(suggested);
                  if (alreadyAdded) return null;
                  return (
                    <button
                      key={suggested}
                      type="button"
                      onClick={() => addSuggestedSkill(suggested)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-orange-50 hover:text-orange-700 text-slate-600 text-[11px] font-semibold transition-colors cursor-pointer border border-slate-200/60"
                    >
                      + {suggested}
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        </div>

        {/* ── 4. Bottom Sticky Action Bar ── */}
        <motion.div
          className="dribbble-card flex items-center justify-between flex-wrap gap-4"
          style={{
            background: 'linear-gradient(135deg, #ffffff 0%, #fffbf8 100%)',
            borderColor: 'rgba(254, 215, 170, 0.7)',
            boxShadow: '0 10px 30px -4px rgba(255, 107, 53, 0.08)',
          }}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.36 }}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-orange-500 to-violet-600 text-white flex items-center justify-center font-bold shadow-md shadow-orange-500/25">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-800">
                Ready to Explore Verified Openings?
              </h4>
              <p className="text-xs text-slate-500">
                Profile and resume defaults are synchronized with the live Discovery Job Feed.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <button
              id="profile-logout-bottom-btn"
              type="button"
              onClick={logout}
              className="dribbble-btn-secondary !border-rose-200 !text-rose-600 hover:!bg-rose-50"
              title="Sign out of ApplyPilot"
            >
              <LogOut className="w-4 h-4 text-rose-600" />
              <span>Log Out</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (setSearchParams) setSearchParams(targetRole, candidateLocation);
                if (setClientScreen) setClientScreen('discovery');
              }}
              className="dribbble-btn-secondary"
            >
              <span>Go to Job Feed</span>
              <ArrowRight className="w-4 h-4 text-orange-600" />
            </button>

            <button
              id="settings-save-bottom-btn"
              onClick={handleSaveAll}
              disabled={isSaving}
              className="dribbble-btn-primary"
            >
              {isSaving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Save Profile Changes</span>
                </>
              )}
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  );
};
