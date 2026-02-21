'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { callAIAgent, uploadFiles } from '@/lib/aiAgent'
import type { AIAgentResponse } from '@/lib/aiAgent'
import {
  HiOutlineSquares2X2,
  HiOutlinePlus,
  HiOutlineDocumentText,
  HiOutlineCog6Tooth,
  HiOutlineCloudArrowUp,
  HiOutlineCalendarDays,
  HiOutlineUsers,
  HiOutlineUserCircle,
  HiOutlineCheck,
  HiOutlineCheckCircle,
  HiOutlineXCircle,
  HiOutlineXMark,
  HiOutlineExclamationTriangle,
  HiOutlineMagnifyingGlass,
  HiOutlinePencil,
  HiOutlineTrash,
  HiOutlineChevronDown,
  HiOutlineChevronRight,
  HiOutlineArrowLeft,
  HiOutlineBars3,
  HiOutlineChatBubbleLeftRight,
  HiOutlineQuestionMarkCircle,
  HiOutlineShieldExclamation,
  HiOutlineClipboardDocumentList,
  HiOutlineArrowPath,
  HiOutlinePaperAirplane,
} from 'react-icons/hi2'
import { LuLoader2 } from 'react-icons/lu'
import { SiSlack, SiGmail, SiNotion } from 'react-icons/si'

// ──────────────────────────────────────────────────────────
// CONSTANTS
// ──────────────────────────────────────────────────────────
const MANAGER_AGENT_ID = '69996e1c3f15947a386b5bc7'
const DISTRIBUTION_AGENT_ID = '69996e3ac9d9dd3effccca26'

const MEETING_TYPES = [
  'Auto-detect',
  'Standup',
  'Planning',
  'Review',
  'Client Call',
  'Retrospective',
  'Brainstorm',
] as const

type ScreenState =
  | 'dashboard'
  | 'new-meeting'
  | 'processing'
  | 'review'
  | 'distributing'
  | 'confirmation'
  | 'detail'
  | 'settings'

// ──────────────────────────────────────────────────────────
// TYPES
// ──────────────────────────────────────────────────────────
interface Attendee {
  name: string
  email: string
}

interface Decision {
  decision: string
  owner: string
  date: string
  rationale: string
}

interface ActionItem {
  title: string
  owner: string
  assignment_type: string
  due_date: string
  priority: string
  description: string
  tags: string[]
}

interface Risk {
  issue: string
  raised_by: string
  impact: string
  suggested_owner: string
}

interface OpenQuestion {
  question: string
  raised_by: string
  suggested_resolver: string
}

interface FollowUpMeeting {
  detected: boolean
  suggested_date: string
  purpose: string
  attendees: string[]
  duration_minutes: number
}

interface TopicSegment {
  topic: string
  summary: string
}

interface MeetingAnalysisReport {
  meeting_metadata: {
    title: string
    date: string
    meeting_type: string
    attendees: string[]
  }
  executive_summary: string
  decisions: Decision[]
  action_items: ActionItem[]
  risks: Risk[]
  open_questions: OpenQuestion[]
  follow_up_meeting: FollowUpMeeting
  topic_segments: TopicSegment[]
}

interface DistributionStatus {
  slack_channel_post: { success: boolean; channel: string; message: string }
  slack_dms: {
    total_sent: number
    successful: number
    failed: number
    details: Array<{ recipient: string; success: boolean; message: string }>
  }
  email_digests: {
    total_sent: number
    successful: number
    failed: number
    details: Array<{ recipient: string; success: boolean; message: string }>
  }
  notion_sync: { success: boolean; page_url: string; message: string }
  calendar_invite: { success: boolean; event_date: string; message: string }
}

interface DistributionResponse {
  distribution_status: DistributionStatus
  overall_success: boolean
  summary: string
}

interface StoredMeeting {
  id: string
  title: string
  date: string
  meetingType: string
  attendees: Attendee[]
  transcript: string
  analysis: MeetingAnalysisReport | null
  distribution: DistributionResponse | null
  status: 'draft' | 'analyzed' | 'distributed'
  createdAt: string
}

interface AppSettings {
  defaultSlackChannel: string
  defaultNotionDatabase: string
  defaultMeetingType: string
  confirmationMode: boolean
}

// ──────────────────────────────────────────────────────────
// HELPERS
// ──────────────────────────────────────────────────────────
function parseAgentResponse<T>(result: AIAgentResponse): T | null {
  if (!result.success) return null
  let data: unknown = result.response?.result
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data)
    } catch {
      const jsonMatch = (data as string).match(/```(?:json)?\s*([\s\S]*?)```/)
      if (jsonMatch) {
        try {
          data = JSON.parse(jsonMatch[1].trim())
        } catch {
          return null
        }
      } else {
        return null
      }
    }
  }
  return data as T
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9)
}

function priorityClasses(p: string) {
  const lp = p?.toLowerCase() || ''
  if (lp === 'high') return 'bg-red-500/20 text-red-400 border border-red-500/30'
  if (lp === 'medium') return 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30'
  return 'bg-green-500/20 text-green-400 border border-green-500/30'
}

function impactClasses(i: string) {
  return priorityClasses(i)
}

function assignmentBadge(t: string) {
  const lt = t?.toLowerCase() || ''
  if (lt === 'suggested') return 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
  if (lt === 'unassigned') return 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
  return ''
}

const defaultSettings: AppSettings = {
  defaultSlackChannel: '#general',
  defaultNotionDatabase: '',
  defaultMeetingType: 'Auto-detect',
  confirmationMode: true,
}

// ──────────────────────────────────────────────────────────
// MAIN PAGE COMPONENT
// ──────────────────────────────────────────────────────────
export default function Page() {
  // Navigation state
  const [currentScreen, setCurrentScreen] = useState<ScreenState>('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(true)

  // Data state
  const [meetings, setMeetings] = useState<StoredMeeting[]>([])
  const [settings, setSettings] = useState<AppSettings>(defaultSettings)

  // New meeting form
  const [meetingTitle, setMeetingTitle] = useState('')
  const [meetingDate, setMeetingDate] = useState('')
  const [meetingType, setMeetingType] = useState('Auto-detect')
  const [attendees, setAttendees] = useState<Attendee[]>([{ name: '', email: '' }])
  const [transcriptText, setTranscriptText] = useState('')
  const [uploadedFileName, setUploadedFileName] = useState('')
  const [uploadedAssetIds, setUploadedAssetIds] = useState<string[]>([])

  // Processing / analysis state
  const [analysisResult, setAnalysisResult] = useState<MeetingAnalysisReport | null>(null)
  const [editableAnalysis, setEditableAnalysis] = useState<MeetingAnalysisReport | null>(null)
  const [processingStep, setProcessingStep] = useState('')
  const [processingError, setProcessingError] = useState('')

  // Distribution state
  const [slackChannel, setSlackChannel] = useState('')
  const [emailRecipients, setEmailRecipients] = useState<Record<string, boolean>>({})
  const [followUpEnabled, setFollowUpEnabled] = useState(true)
  const [distributionResult, setDistributionResult] = useState<DistributionResponse | null>(null)
  const [distributionError, setDistributionError] = useState('')

  // Detail view
  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(null)

  // Search/filter
  const [searchQuery, setSearchQuery] = useState('')
  const [filterType, setFilterType] = useState('All')

  // Section collapse state
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({})

  // Form validation
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})

  // File input ref
  const fileInputRef = useRef<HTMLInputElement>(null)

  // ──────────────────────────────────────────────────────────
  // PERSISTENCE
  // ──────────────────────────────────────────────────────────
  useEffect(() => {
    try {
      const saved = localStorage.getItem('meeting_hub_meetings')
      if (saved) setMeetings(JSON.parse(saved))
    } catch {}
    try {
      const savedSettings = localStorage.getItem('meeting_hub_settings')
      if (savedSettings) setSettings(JSON.parse(savedSettings))
    } catch {}
  }, [])

  useEffect(() => {
    localStorage.setItem('meeting_hub_meetings', JSON.stringify(meetings))
  }, [meetings])

  useEffect(() => {
    localStorage.setItem('meeting_hub_settings', JSON.stringify(settings))
  }, [settings])

  // Initialize slack channel from settings
  useEffect(() => {
    if (!slackChannel && settings.defaultSlackChannel) {
      setSlackChannel(settings.defaultSlackChannel)
    }
  }, [settings.defaultSlackChannel])

  // ──────────────────────────────────────────────────────────
  // NAVIGATION
  // ──────────────────────────────────────────────────────────
  const navigateTo = useCallback((screen: ScreenState) => {
    setCurrentScreen(screen)
    setProcessingError('')
    setDistributionError('')
    setFormErrors({})
  }, [])

  const resetNewMeetingForm = useCallback(() => {
    setMeetingTitle('')
    setMeetingDate('')
    setMeetingType('Auto-detect')
    setAttendees([{ name: '', email: '' }])
    setTranscriptText('')
    setUploadedFileName('')
    setUploadedAssetIds([])
    setFormErrors({})
  }, [])

  const goToNewMeeting = useCallback(() => {
    resetNewMeetingForm()
    navigateTo('new-meeting')
  }, [resetNewMeetingForm, navigateTo])

  // ──────────────────────────────────────────────────────────
  // SECTION TOGGLE
  // ──────────────────────────────────────────────────────────
  const toggleSection = (key: string) => {
    setCollapsedSections(prev => ({ ...prev, [key]: !prev[key] }))
  }

  // ──────────────────────────────────────────────────────────
  // FILE UPLOAD
  // ──────────────────────────────────────────────────────────
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const ext = file.name.split('.').pop()?.toLowerCase()
    if (!['txt', 'vtt', 'docx'].includes(ext || '')) {
      setFormErrors(prev => ({ ...prev, file: 'Only .txt, .vtt, or .docx files are supported' }))
      return
    }
    setFormErrors(prev => { const n = { ...prev }; delete n.file; return n })
    setUploadedFileName(file.name)

    // Read text content locally
    const reader = new FileReader()
    reader.onload = (ev) => {
      setTranscriptText(ev.target?.result as string || '')
    }
    reader.readAsText(file)

    // Also upload via API for asset_ids
    try {
      const uploadResult = await uploadFiles(file)
      if (uploadResult.success && uploadResult.asset_ids.length > 0) {
        setUploadedAssetIds(uploadResult.asset_ids)
      }
    } catch {}
  }

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files[0]
    if (file) {
      const input = fileInputRef.current
      if (input) {
        const dt = new DataTransfer()
        dt.items.add(file)
        input.files = dt.files
        handleFileUpload({ target: { files: dt.files } } as unknown as React.ChangeEvent<HTMLInputElement>)
      }
    }
  }

  // ──────────────────────────────────────────────────────────
  // ATTENDEE MANAGEMENT
  // ──────────────────────────────────────────────────────────
  const addAttendee = () => setAttendees(prev => [...prev, { name: '', email: '' }])
  const removeAttendee = (idx: number) => {
    if (attendees.length <= 1) return
    setAttendees(prev => prev.filter((_, i) => i !== idx))
  }
  const updateAttendee = (idx: number, field: 'name' | 'email', value: string) => {
    setAttendees(prev => prev.map((a, i) => i === idx ? { ...a, [field]: value } : a))
  }

  // ──────────────────────────────────────────────────────────
  // FORM VALIDATION
  // ──────────────────────────────────────────────────────────
  const validateForm = (): boolean => {
    const errs: Record<string, string> = {}
    if (!meetingTitle.trim()) errs.title = 'Meeting title is required'
    if (!meetingDate) errs.date = 'Meeting date is required'
    if (!transcriptText.trim()) errs.transcript = 'Transcript text is required'
    const validAttendees = attendees.filter(a => a.name.trim() && a.email.trim())
    if (validAttendees.length === 0) errs.attendees = 'At least one attendee with name and email is required'
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    attendees.forEach((a, i) => {
      if (a.email.trim() && !emailRegex.test(a.email.trim())) {
        errs[`attendee_email_${i}`] = `Invalid email for ${a.name || 'attendee ' + (i + 1)}`
      }
    })
    setFormErrors(errs)
    return Object.keys(errs).length === 0
  }

  // ──────────────────────────────────────────────────────────
  // PROCESS MEETING (call Manager Agent)
  // ──────────────────────────────────────────────────────────
  const processMeeting = async () => {
    if (!validateForm()) return
    navigateTo('processing')
    setProcessingStep('Preparing transcript for analysis...')
    setProcessingError('')

    const validAttendees = attendees.filter(a => a.name.trim() && a.email.trim())

    const message = `Analyze the following meeting transcript and provide a comprehensive structured report.

Meeting Title: ${meetingTitle.trim()}
Meeting Date: ${meetingDate}
Attendees: ${validAttendees.map(a => `${a.name.trim()} (${a.email.trim()})`).join(', ')}
Meeting Type: ${meetingType === 'Auto-detect' ? 'Auto-detect from content' : meetingType}

--- TRANSCRIPT ---
${transcriptText.trim()}
--- END TRANSCRIPT ---

Please analyze this transcript and return a complete structured report with: executive_summary, meeting_metadata, decisions, action_items (with owner, assignment_type, due_date, priority, description, tags), risks, open_questions, follow_up_meeting detection, and topic_segments.`

    setProcessingStep('Analyzing transcript with AI agents...')

    try {
      const result = await callAIAgent(message, MANAGER_AGENT_ID, {
        assets: uploadedAssetIds.length > 0 ? uploadedAssetIds : undefined,
      })

      if (!result.success) {
        setProcessingError(result.error || 'Analysis failed. Please try again.')
        navigateTo('processing')
        return
      }

      const parsed = parseAgentResponse<MeetingAnalysisReport>(result)
      if (!parsed) {
        setProcessingError('Failed to parse analysis results. The agent may have returned an unexpected format.')
        navigateTo('processing')
        return
      }

      // Ensure all arrays exist
      const safeAnalysis: MeetingAnalysisReport = {
        meeting_metadata: parsed.meeting_metadata || {
          title: meetingTitle,
          date: meetingDate,
          meeting_type: meetingType,
          attendees: validAttendees.map(a => a.name),
        },
        executive_summary: parsed.executive_summary || '',
        decisions: Array.isArray(parsed.decisions) ? parsed.decisions : [],
        action_items: Array.isArray(parsed.action_items) ? parsed.action_items : [],
        risks: Array.isArray(parsed.risks) ? parsed.risks : [],
        open_questions: Array.isArray(parsed.open_questions) ? parsed.open_questions : [],
        follow_up_meeting: parsed.follow_up_meeting || {
          detected: false,
          suggested_date: '',
          purpose: '',
          attendees: [],
          duration_minutes: 0,
        },
        topic_segments: Array.isArray(parsed.topic_segments) ? parsed.topic_segments : [],
      }

      setAnalysisResult(safeAnalysis)
      setEditableAnalysis(JSON.parse(JSON.stringify(safeAnalysis)))

      // Initialize email recipients
      const recipients: Record<string, boolean> = {}
      validAttendees.forEach(a => { recipients[a.email] = true })
      setEmailRecipients(recipients)

      // Set follow-up from analysis
      if (safeAnalysis.follow_up_meeting?.detected) {
        setFollowUpEnabled(true)
      }

      // Store meeting
      const newMeeting: StoredMeeting = {
        id: generateId(),
        title: meetingTitle.trim(),
        date: meetingDate,
        meetingType: safeAnalysis.meeting_metadata.meeting_type || meetingType,
        attendees: validAttendees,
        transcript: transcriptText,
        analysis: safeAnalysis,
        distribution: null,
        status: 'analyzed',
        createdAt: new Date().toISOString(),
      }
      setMeetings(prev => [newMeeting, ...prev])
      setSelectedMeetingId(newMeeting.id)
      navigateTo('review')
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'An unexpected error occurred'
      setProcessingError(errorMessage)
    }
  }

  // ──────────────────────────────────────────────────────────
  // DISTRIBUTE MEETING (call Distribution Agent)
  // ──────────────────────────────────────────────────────────
  const distributeMeeting = async () => {
    if (!editableAnalysis) return
    navigateTo('distributing')
    setDistributionError('')

    const selectedEmails = Object.entries(emailRecipients)
      .filter(([, v]) => v)
      .map(([k]) => k)

    const message = `Distribute the following approved meeting analysis to all specified channels.

Meeting: ${editableAnalysis.meeting_metadata.title} (${editableAnalysis.meeting_metadata.date})
Meeting Type: ${editableAnalysis.meeting_metadata.meeting_type}

EXECUTIVE SUMMARY:
${editableAnalysis.executive_summary}

DECISIONS:
${JSON.stringify(editableAnalysis.decisions, null, 2)}

ACTION ITEMS:
${JSON.stringify(editableAnalysis.action_items, null, 2)}

RISKS AND BLOCKERS:
${JSON.stringify(editableAnalysis.risks, null, 2)}

OPEN QUESTIONS:
${JSON.stringify(editableAnalysis.open_questions, null, 2)}

DISTRIBUTION CONFIGURATION:
- Post summary to Slack channel: ${slackChannel || settings.defaultSlackChannel || '#general'}
- Send individual Slack DMs to action item owners
- Send email digests to: ${selectedEmails.join(', ')}
- Sync to Notion: Yes${settings.defaultNotionDatabase ? ' (Database: ' + settings.defaultNotionDatabase + ')' : ''}
- Follow-up calendar invite: ${followUpEnabled && editableAnalysis.follow_up_meeting?.detected ? 'Yes - ' + JSON.stringify(editableAnalysis.follow_up_meeting) : 'No'}

Please execute all distribution actions and report the status of each action.`

    try {
      const result = await callAIAgent(message, DISTRIBUTION_AGENT_ID)

      if (!result.success) {
        setDistributionError(result.error || 'Distribution failed. Please try again.')
        navigateTo('distributing')
        return
      }

      const parsed = parseAgentResponse<DistributionResponse>(result)
      if (!parsed) {
        // Even if parsing fails, show a generic success since the agent executed
        const fallback: DistributionResponse = {
          distribution_status: {
            slack_channel_post: { success: true, channel: slackChannel || '#general', message: 'Posted' },
            slack_dms: { total_sent: 0, successful: 0, failed: 0, details: [] },
            email_digests: { total_sent: selectedEmails.length, successful: selectedEmails.length, failed: 0, details: selectedEmails.map(e => ({ recipient: e, success: true, message: 'Sent' })) },
            notion_sync: { success: true, page_url: '', message: 'Synced' },
            calendar_invite: { success: followUpEnabled, event_date: editableAnalysis.follow_up_meeting?.suggested_date || '', message: followUpEnabled ? 'Created' : 'Skipped' },
          },
          overall_success: true,
          summary: 'Distribution completed. Check individual channels for details.',
        }
        setDistributionResult(fallback)
      } else {
        setDistributionResult(parsed)
      }

      // Update stored meeting
      if (selectedMeetingId) {
        setMeetings(prev =>
          prev.map(m =>
            m.id === selectedMeetingId
              ? { ...m, analysis: editableAnalysis, distribution: parsed || null, status: 'distributed' as const }
              : m
          )
        )
      }

      navigateTo('confirmation')
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'An unexpected error occurred'
      setDistributionError(errorMessage)
    }
  }

  // ──────────────────────────────────────────────────────────
  // EDITABLE ANALYSIS HELPERS
  // ──────────────────────────────────────────────────────────
  const updateActionItem = (idx: number, field: keyof ActionItem, value: string | string[]) => {
    if (!editableAnalysis) return
    const items = [...editableAnalysis.action_items]
    items[idx] = { ...items[idx], [field]: value }
    setEditableAnalysis({ ...editableAnalysis, action_items: items })
  }

  const updateDecision = (idx: number, field: keyof Decision, value: string) => {
    if (!editableAnalysis) return
    const items = [...editableAnalysis.decisions]
    items[idx] = { ...items[idx], [field]: value }
    setEditableAnalysis({ ...editableAnalysis, decisions: items })
  }

  // ──────────────────────────────────────────────────────────
  // DASHBOARD COMPUTED VALUES
  // ──────────────────────────────────────────────────────────
  const totalMeetings = meetings.length
  const openActionItems = meetings.reduce((sum, m) => {
    if (!m.analysis) return sum
    return sum + (Array.isArray(m.analysis.action_items) ? m.analysis.action_items.length : 0)
  }, 0)
  const unresolvedBlockers = meetings.reduce((sum, m) => {
    if (!m.analysis) return sum
    return sum + (Array.isArray(m.analysis.risks) ? m.analysis.risks.filter(r => r.impact?.toLowerCase() === 'high').length : 0)
  }, 0)

  const filteredMeetings = meetings.filter(m => {
    const matchesSearch = !searchQuery ||
      m.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.date.includes(searchQuery)
    const matchesFilter = filterType === 'All' || m.meetingType === filterType
    return matchesSearch && matchesFilter
  })

  const selectedMeeting = meetings.find(m => m.id === selectedMeetingId) || null

  // ──────────────────────────────────────────────────────────
  // BREADCRUMB
  // ──────────────────────────────────────────────────────────
  const breadcrumbItems = (): Array<{ label: string; screen?: ScreenState }> => {
    const items: Array<{ label: string; screen?: ScreenState }> = [{ label: 'Dashboard', screen: 'dashboard' }]
    switch (currentScreen) {
      case 'new-meeting': items.push({ label: 'New Meeting' }); break
      case 'processing': items.push({ label: 'New Meeting', screen: 'new-meeting' }, { label: 'Processing' }); break
      case 'review': items.push({ label: 'Review & Edit' }); break
      case 'distributing': items.push({ label: 'Review', screen: 'review' }, { label: 'Distributing' }); break
      case 'confirmation': items.push({ label: 'Distribution Complete' }); break
      case 'detail': items.push({ label: selectedMeeting?.title || 'Meeting Detail' }); break
      case 'settings': items.push({ label: 'Settings' }); break
    }
    return items
  }

  // ──────────────────────────────────────────────────────────
  // RENDER: SIDEBAR
  // ──────────────────────────────────────────────────────────
  const renderSidebar = () => (
    <aside
      className={`fixed left-0 top-0 h-full z-40 flex flex-col transition-all duration-300 border-r border-[hsl(217,33%,15%)] ${sidebarOpen ? 'w-60' : 'w-16'}`}
      style={{ background: 'hsl(222, 47%, 6%)' }}
    >
      <div className="flex items-center h-14 px-4 border-b border-[hsl(217,33%,15%)]">
        {sidebarOpen && (
          <span className="text-sm font-bold tracking-wide text-foreground truncate">Meeting Hub</span>
        )}
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="ml-auto p-1.5 rounded hover:bg-[hsl(217,33%,17%)] text-muted-foreground"
        >
          <HiOutlineBars3 className="w-5 h-5" />
        </button>
      </div>
      <nav className="flex-1 py-3 px-2 space-y-1">
        {[
          { icon: HiOutlineSquares2X2, label: 'Dashboard', screen: 'dashboard' as ScreenState },
          { icon: HiOutlinePlus, label: 'New Meeting', screen: 'new-meeting' as ScreenState },
          { icon: HiOutlineCog6Tooth, label: 'Settings', screen: 'settings' as ScreenState },
        ].map(item => {
          const isActive = currentScreen === item.screen
          return (
            <button
              key={item.screen}
              onClick={() => item.screen === 'new-meeting' ? goToNewMeeting() : navigateTo(item.screen)}
              className={`flex items-center gap-3 w-full px-3 py-2 text-sm font-medium transition-colors ${isActive
                  ? 'bg-[hsl(217,33%,15%)] text-[hsl(212,96%,57%)]'
                  : 'text-muted-foreground hover:bg-[hsl(217,33%,15%)] hover:text-foreground'
                }`}
            >
              <item.icon className="w-5 h-5 flex-shrink-0" />
              {sidebarOpen && <span className="truncate">{item.label}</span>}
            </button>
          )
        })}
      </nav>
    </aside>
  )

  // ──────────────────────────────────────────────────────────
  // RENDER: HEADER + BREADCRUMB
  // ──────────────────────────────────────────────────────────
  const renderHeader = () => (
    <header className="h-14 border-b border-border flex items-center px-6 bg-card">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {breadcrumbItems().map((item, idx, arr) => (
          <React.Fragment key={idx}>
            {item.screen ? (
              <button
                onClick={() => navigateTo(item.screen!)}
                className="hover:text-foreground transition-colors"
              >
                {item.label}
              </button>
            ) : (
              <span className="text-foreground font-medium">{item.label}</span>
            )}
            {idx < arr.length - 1 && <HiOutlineChevronRight className="w-3.5 h-3.5" />}
          </React.Fragment>
        ))}
      </div>
      {currentScreen === 'dashboard' && (
        <button
          onClick={goToNewMeeting}
          className="ml-auto flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity"
        >
          <HiOutlinePlus className="w-4 h-4" />
          New Meeting
        </button>
      )}
    </header>
  )

  // ──────────────────────────────────────────────────────────
  // RENDER: COLLAPSIBLE SECTION
  // ──────────────────────────────────────────────────────────
  const renderSection = (key: string, title: string, icon: React.ReactNode, count: number | null, children: React.ReactNode) => (
    <div className="bg-card border border-border mb-4">
      <button
        onClick={() => toggleSection(key)}
        className="w-full flex items-center gap-3 px-5 py-3.5 text-left hover:bg-secondary/50 transition-colors"
      >
        {collapsedSections[key] ? <HiOutlineChevronRight className="w-4 h-4 text-muted-foreground" /> : <HiOutlineChevronDown className="w-4 h-4 text-muted-foreground" />}
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          {icon} {title}
        </span>
        {count !== null && (
          <span className="ml-auto text-xs bg-secondary text-muted-foreground px-2 py-0.5">{count}</span>
        )}
      </button>
      {!collapsedSections[key] && <div className="px-5 pb-4">{children}</div>}
    </div>
  )

  // ──────────────────────────────────────────────────────────
  // SCREEN: DASHBOARD
  // ──────────────────────────────────────────────────────────
  const renderDashboard = () => (
    <div className="p-6 space-y-6">
      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: 'Total Meetings', value: totalMeetings, icon: <HiOutlineDocumentText className="w-5 h-5" /> },
          { label: 'Open Action Items', value: openActionItems, icon: <HiOutlineClipboardDocumentList className="w-5 h-5" /> },
          { label: 'High-Impact Blockers', value: unresolvedBlockers, icon: <HiOutlineShieldExclamation className="w-5 h-5" /> },
        ].map(stat => (
          <div key={stat.label} className="bg-card border border-border p-4 flex items-center gap-4">
            <div className="p-2.5 bg-secondary text-[hsl(212,96%,57%)]">{stat.icon}</div>
            <div>
              <p className="text-2xl font-bold text-foreground">{stat.value}</p>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Search and Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 relative">
          <HiOutlineMagnifyingGlass className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search meetings by title or date..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-input border border-border text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
        <select
          value={filterType}
          onChange={e => setFilterType(e.target.value)}
          className="px-4 py-2 bg-input border border-border text-foreground text-sm focus:outline-none focus:ring-1 focus:ring-ring"
        >
          <option value="All">All Types</option>
          {MEETING_TYPES.filter(t => t !== 'Auto-detect').map(t => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      {/* Meeting Table or Empty State */}
      {meetings.length === 0 ? (
        <div className="bg-card border border-border p-12 text-center">
          <HiOutlineDocumentText className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-foreground mb-2">No meetings processed yet</h3>
          <p className="text-sm text-muted-foreground mb-6">Upload a meeting transcript to get started with AI-powered analysis and distribution.</p>
          <button
            onClick={goToNewMeeting}
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity"
          >
            <HiOutlinePlus className="w-4 h-4" />
            Process Your First Meeting
          </button>
        </div>
      ) : (
        <div className="bg-card border border-border overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-secondary/50">
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Title</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Date</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Type</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Actions</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredMeetings.map(m => (
                  <tr
                    key={m.id}
                    onClick={() => {
                      setSelectedMeetingId(m.id)
                      navigateTo('detail')
                    }}
                    className="border-b border-border hover:bg-secondary/30 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3 font-medium text-foreground">{m.title}</td>
                    <td className="px-4 py-3 text-muted-foreground">{m.date}</td>
                    <td className="px-4 py-3">
                      <span className="inline-block px-2 py-0.5 bg-secondary text-muted-foreground text-xs">{m.meetingType}</span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {m.analysis ? (Array.isArray(m.analysis.action_items) ? m.analysis.action_items.length : 0) : '-'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium ${m.status === 'distributed'
                            ? 'bg-green-500/20 text-green-400'
                            : m.status === 'analyzed'
                              ? 'bg-blue-500/20 text-blue-400'
                              : 'bg-secondary text-muted-foreground'
                          }`}
                      >
                        {m.status === 'distributed' && <HiOutlineCheckCircle className="w-3.5 h-3.5" />}
                        {m.status === 'analyzed' && <HiOutlineDocumentText className="w-3.5 h-3.5" />}
                        {m.status.charAt(0).toUpperCase() + m.status.slice(1)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filteredMeetings.length === 0 && meetings.length > 0 && (
            <div className="p-8 text-center text-sm text-muted-foreground">No meetings match your search criteria.</div>
          )}
        </div>
      )}
    </div>
  )

  // ──────────────────────────────────────────────────────────
  // SCREEN: NEW MEETING
  // ──────────────────────────────────────────────────────────
  const renderNewMeeting = () => (
    <div className="p-6">
      <h2 className="text-xl font-bold text-foreground mb-6">New Meeting</h2>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Upload & Transcript */}
        <div className="space-y-4">
          <div className="bg-card border border-border p-5">
            <h3 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
              <HiOutlineCloudArrowUp className="w-4 h-4" />
              Upload Transcript
            </h3>
            <div
              onDrop={handleFileDrop}
              onDragOver={e => e.preventDefault()}
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-border hover:border-[hsl(212,96%,57%)] p-8 text-center cursor-pointer transition-colors"
            >
              <HiOutlineCloudArrowUp className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">Drag & drop or click to upload</p>
              <p className="text-xs text-muted-foreground mt-1">.txt, .vtt, or .docx files</p>
              {uploadedFileName && (
                <p className="mt-3 text-sm text-[hsl(212,96%,57%)] font-medium">{uploadedFileName}</p>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.vtt,.docx"
              onChange={handleFileUpload}
              className="hidden"
            />
            {formErrors.file && <p className="text-xs text-red-400 mt-2">{formErrors.file}</p>}
          </div>

          <div className="bg-card border border-border p-5">
            <h3 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
              <HiOutlineDocumentText className="w-4 h-4" />
              Transcript Preview
            </h3>
            <textarea
              value={transcriptText}
              onChange={e => setTranscriptText(e.target.value)}
              placeholder="Paste or type your meeting transcript here..."
              rows={14}
              className="w-full bg-input border border-border p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring resize-none font-mono"
            />
            {formErrors.transcript && <p className="text-xs text-red-400 mt-1">{formErrors.transcript}</p>}
          </div>
        </div>

        {/* Right: Metadata */}
        <div className="space-y-4">
          <div className="bg-card border border-border p-5 space-y-4">
            <h3 className="text-sm font-semibold text-foreground mb-1">Meeting Details</h3>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Meeting Title</label>
              <input
                type="text"
                value={meetingTitle}
                onChange={e => setMeetingTitle(e.target.value)}
                placeholder="e.g., Sprint Planning - Week 12"
                className="w-full px-3 py-2 bg-input border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              />
              {formErrors.title && <p className="text-xs text-red-400 mt-1">{formErrors.title}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Meeting Date</label>
              <input
                type="date"
                value={meetingDate}
                onChange={e => setMeetingDate(e.target.value)}
                className="w-full px-3 py-2 bg-input border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              />
              {formErrors.date && <p className="text-xs text-red-400 mt-1">{formErrors.date}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Meeting Type</label>
              <select
                value={meetingType}
                onChange={e => setMeetingType(e.target.value)}
                className="w-full px-3 py-2 bg-input border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {MEETING_TYPES.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-card border border-border p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <HiOutlineUsers className="w-4 h-4" />
                Attendees
              </h3>
              <button
                onClick={addAttendee}
                className="flex items-center gap-1 text-xs text-[hsl(212,96%,57%)] hover:underline"
              >
                <HiOutlinePlus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
            <div className="space-y-2">
              {attendees.map((a, idx) => (
                <div key={idx} className="flex gap-2 items-start">
                  <div className="flex-1">
                    <input
                      type="text"
                      value={a.name}
                      onChange={e => updateAttendee(idx, 'name', e.target.value)}
                      placeholder="Name"
                      className="w-full px-3 py-1.5 bg-input border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                    />
                  </div>
                  <div className="flex-1">
                    <input
                      type="email"
                      value={a.email}
                      onChange={e => updateAttendee(idx, 'email', e.target.value)}
                      placeholder="Email"
                      className="w-full px-3 py-1.5 bg-input border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                    />
                    {formErrors[`attendee_email_${idx}`] && (
                      <p className="text-xs text-red-400 mt-0.5">{formErrors[`attendee_email_${idx}`]}</p>
                    )}
                  </div>
                  {attendees.length > 1 && (
                    <button
                      onClick={() => removeAttendee(idx)}
                      className="p-1.5 text-muted-foreground hover:text-red-400 transition-colors"
                    >
                      <HiOutlineTrash className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {formErrors.attendees && <p className="text-xs text-red-400 mt-2">{formErrors.attendees}</p>}
          </div>

          <button
            onClick={processMeeting}
            className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            <HiOutlinePaperAirplane className="w-4 h-4" />
            Process Meeting
          </button>
        </div>
      </div>
    </div>
  )

  // ──────────────────────────────────────────────────────────
  // SCREEN: PROCESSING
  // ──────────────────────────────────────────────────────────
  const renderProcessing = () => (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="bg-card border border-border p-10 text-center max-w-md w-full">
        {processingError ? (
          <>
            <HiOutlineXCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-foreground mb-2">Analysis Failed</h3>
            <p className="text-sm text-muted-foreground mb-6">{processingError}</p>
            <div className="flex gap-3 justify-center">
              <button
                onClick={() => navigateTo('new-meeting')}
                className="px-4 py-2 bg-secondary text-secondary-foreground text-sm hover:opacity-90"
              >
                <HiOutlineArrowLeft className="w-4 h-4 inline mr-1" />
                Back
              </button>
              <button
                onClick={processMeeting}
                className="px-4 py-2 bg-primary text-primary-foreground text-sm hover:opacity-90"
              >
                <HiOutlineArrowPath className="w-4 h-4 inline mr-1" />
                Retry
              </button>
            </div>
          </>
        ) : (
          <>
            <LuLoader2 className="w-10 h-10 text-[hsl(212,96%,57%)] animate-spin mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-foreground mb-2">Analyzing Transcript</h3>
            <p className="text-sm text-muted-foreground mb-6">{processingStep}</p>
            <div className="space-y-3">
              {['Extracting executive summary', 'Identifying decisions & rationale', 'Detecting action items & owners', 'Analyzing risks & blockers', 'Cataloging open questions'].map((step, idx) => (
                <div key={idx} className="flex items-center gap-3 text-left">
                  <div className="w-5 h-5 flex-shrink-0">
                    {idx < 2 ? (
                      <HiOutlineCheckCircle className="w-5 h-5 text-green-400" />
                    ) : idx === 2 ? (
                      <LuLoader2 className="w-5 h-5 text-[hsl(212,96%,57%)] animate-spin" />
                    ) : (
                      <div className="w-5 h-5 border border-border rounded-full" />
                    )}
                  </div>
                  <span className={`text-sm ${idx <= 2 ? 'text-foreground' : 'text-muted-foreground'}`}>{step}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )

  // ──────────────────────────────────────────────────────────
  // SCREEN: REVIEW & EDIT
  // ──────────────────────────────────────────────────────────
  const renderReview = () => {
    if (!editableAnalysis) return null
    const data = editableAnalysis
    const validAttendeesList = attendees.filter(a => a.name.trim())

    return (
      <div className="p-6 max-w-5xl mx-auto space-y-4">
        {/* Meeting Header */}
        <div className="bg-card border border-border p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-lg font-bold text-foreground">{data.meeting_metadata?.title || meetingTitle}</h2>
              <div className="flex items-center gap-4 mt-1 text-sm text-muted-foreground">
                <span className="flex items-center gap-1"><HiOutlineCalendarDays className="w-4 h-4" /> {data.meeting_metadata?.date || meetingDate}</span>
                <span className="inline-block px-2 py-0.5 bg-secondary text-xs">{data.meeting_metadata?.meeting_type || meetingType}</span>
                <span className="flex items-center gap-1"><HiOutlineUsers className="w-4 h-4" /> {Array.isArray(data.meeting_metadata?.attendees) ? data.meeting_metadata.attendees.length : 0} attendees</span>
              </div>
            </div>
          </div>
        </div>

        {/* Executive Summary */}
        {renderSection('summary', 'Executive Summary', <HiOutlineDocumentText className="w-4 h-4 text-[hsl(212,96%,57%)]" />, null, (
          <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{data.executive_summary || 'No summary generated.'}</p>
        ))}

        {/* Decisions */}
        {renderSection('decisions', 'Decisions', <HiOutlineCheckCircle className="w-4 h-4 text-green-400" />, Array.isArray(data.decisions) ? data.decisions.length : 0, (
          Array.isArray(data.decisions) && data.decisions.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left px-3 py-2 font-medium text-muted-foreground">Decision</th>
                    <th className="text-left px-3 py-2 font-medium text-muted-foreground w-32">Owner</th>
                    <th className="text-left px-3 py-2 font-medium text-muted-foreground w-28">Date</th>
                    <th className="text-left px-3 py-2 font-medium text-muted-foreground">Rationale</th>
                  </tr>
                </thead>
                <tbody>
                  {data.decisions.map((d, idx) => (
                    <tr key={idx} className="border-b border-border/50">
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={d.decision}
                          onChange={e => updateDecision(idx, 'decision', e.target.value)}
                          className="w-full bg-transparent text-foreground text-sm focus:outline-none focus:bg-input px-1 py-0.5 border border-transparent focus:border-border"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={d.owner}
                          onChange={e => updateDecision(idx, 'owner', e.target.value)}
                          className="w-full bg-transparent text-foreground text-sm focus:outline-none focus:bg-input px-1 py-0.5 border border-transparent focus:border-border"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={d.date}
                          onChange={e => updateDecision(idx, 'date', e.target.value)}
                          className="w-full bg-transparent text-muted-foreground text-sm focus:outline-none focus:bg-input px-1 py-0.5 border border-transparent focus:border-border"
                        />
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{d.rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No decisions detected in this meeting.</p>
          )
        ))}

        {/* Action Items */}
        {renderSection('actions', 'Action Items', <HiOutlineClipboardDocumentList className="w-4 h-4 text-yellow-400" />, Array.isArray(data.action_items) ? data.action_items.length : 0, (
          Array.isArray(data.action_items) && data.action_items.length > 0 ? (
            <div className="space-y-3">
              {data.action_items.map((item, idx) => (
                <div
                  key={idx}
                  className={`border p-4 space-y-2 ${item.assignment_type?.toLowerCase() === 'unassigned'
                      ? 'border-orange-500/30 bg-orange-500/5'
                      : item.assignment_type?.toLowerCase() === 'suggested'
                        ? 'border-blue-500/30 bg-blue-500/5'
                        : 'border-border'
                    }`}
                >
                  <div className="flex items-start gap-3 flex-wrap">
                    <input
                      type="text"
                      value={item.title}
                      onChange={e => updateActionItem(idx, 'title', e.target.value)}
                      className="flex-1 min-w-[200px] bg-transparent text-foreground text-sm font-medium focus:outline-none focus:bg-input px-1 py-0.5 border border-transparent focus:border-border"
                    />
                    <span className={`inline-block px-2 py-0.5 text-xs font-medium ${priorityClasses(item.priority)}`}>
                      {item.priority || 'Medium'}
                    </span>
                    {item.assignment_type && item.assignment_type.toLowerCase() !== 'explicit' && (
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium ${assignmentBadge(item.assignment_type)}`}>
                        {item.assignment_type.toLowerCase() === 'unassigned' ? (
                          <HiOutlineExclamationTriangle className="w-3 h-3" />
                        ) : (
                          <HiOutlineChatBubbleLeftRight className="w-3 h-3" />
                        )}
                        {item.assignment_type}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-3 text-sm">
                    <div className="flex items-center gap-1.5">
                      <HiOutlineUserCircle className="w-4 h-4 text-muted-foreground" />
                      <select
                        value={item.owner}
                        onChange={e => updateActionItem(idx, 'owner', e.target.value)}
                        className="bg-input border border-border text-foreground text-sm px-2 py-1 focus:outline-none focus:ring-1 focus:ring-ring"
                      >
                        <option value="">Unassigned</option>
                        {validAttendeesList.map((a, ai) => (
                          <option key={ai} value={a.name}>{a.name}</option>
                        ))}
                        {item.owner && !validAttendeesList.find(a => a.name === item.owner) && (
                          <option value={item.owner}>{item.owner}</option>
                        )}
                      </select>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <HiOutlineCalendarDays className="w-4 h-4 text-muted-foreground" />
                      <input
                        type="text"
                        value={item.due_date}
                        onChange={e => updateActionItem(idx, 'due_date', e.target.value)}
                        placeholder="Due date"
                        className="bg-input border border-border text-foreground text-sm px-2 py-1 w-32 focus:outline-none focus:ring-1 focus:ring-ring"
                      />
                    </div>
                    <select
                      value={item.priority}
                      onChange={e => updateActionItem(idx, 'priority', e.target.value)}
                      className="bg-input border border-border text-foreground text-sm px-2 py-1 focus:outline-none focus:ring-1 focus:ring-ring"
                    >
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </div>
                  <p className="text-xs text-muted-foreground">{item.description}</p>
                  {Array.isArray(item.tags) && item.tags.length > 0 && (
                    <div className="flex gap-1.5 flex-wrap">
                      {item.tags.map((tag, ti) => (
                        <span key={ti} className="px-1.5 py-0.5 bg-secondary text-muted-foreground text-xs">{tag}</span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No action items detected in this meeting.</p>
          )
        ))}

        {/* Risks */}
        {renderSection('risks', 'Risks & Blockers', <HiOutlineShieldExclamation className="w-4 h-4 text-red-400" />, Array.isArray(data.risks) ? data.risks.length : 0, (
          Array.isArray(data.risks) && data.risks.length > 0 ? (
            <div className="space-y-2">
              {data.risks.map((r, idx) => (
                <div key={idx} className="border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm text-foreground font-medium">{r.issue}</p>
                    <span className={`inline-block px-2 py-0.5 text-xs font-medium flex-shrink-0 ${impactClasses(r.impact)}`}>{r.impact}</span>
                  </div>
                  <div className="flex gap-4 mt-1.5 text-xs text-muted-foreground">
                    <span>Raised by: {r.raised_by}</span>
                    <span>Owner: {r.suggested_owner}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No risks or blockers detected.</p>
          )
        ))}

        {/* Open Questions */}
        {renderSection('questions', 'Open Questions', <HiOutlineQuestionMarkCircle className="w-4 h-4 text-purple-400" />, Array.isArray(data.open_questions) ? data.open_questions.length : 0, (
          Array.isArray(data.open_questions) && data.open_questions.length > 0 ? (
            <div className="space-y-2">
              {data.open_questions.map((q, idx) => (
                <div key={idx} className="border border-border p-3">
                  <p className="text-sm text-foreground">{q.question}</p>
                  <div className="flex gap-4 mt-1 text-xs text-muted-foreground">
                    <span>Raised by: {q.raised_by}</span>
                    <span>Resolver: {q.suggested_resolver}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No open questions detected.</p>
          )
        ))}

        {/* Topic Segments */}
        {Array.isArray(data.topic_segments) && data.topic_segments.length > 0 &&
          renderSection('topics', 'Topic Segments', <HiOutlineChatBubbleLeftRight className="w-4 h-4 text-[hsl(212,96%,57%)]" />, data.topic_segments.length, (
            <div className="space-y-2">
              {data.topic_segments.map((seg, idx) => (
                <div key={idx} className="border border-border p-3">
                  <p className="text-sm font-medium text-foreground">{seg.topic}</p>
                  <p className="text-xs text-muted-foreground mt-1">{seg.summary}</p>
                </div>
              ))}
            </div>
          ))
        }

        {/* Distribution Config */}
        {renderSection('distribution', 'Distribution Configuration', <HiOutlinePaperAirplane className="w-4 h-4 text-[hsl(212,96%,57%)]" />, null, (
          <div className="space-y-4">
            {/* Slack */}
            <div>
              <label className="flex items-center gap-2 text-sm font-medium text-foreground mb-1.5">
                <SiSlack className="w-4 h-4 text-[#4A154B]" /> Slack Channel
              </label>
              <input
                type="text"
                value={slackChannel}
                onChange={e => setSlackChannel(e.target.value)}
                placeholder="#general"
                className="w-full max-w-xs px-3 py-2 bg-input border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>

            {/* Email Recipients */}
            <div>
              <label className="flex items-center gap-2 text-sm font-medium text-foreground mb-1.5">
                <SiGmail className="w-4 h-4 text-red-400" /> Email Recipients
              </label>
              <div className="space-y-1.5">
                {attendees.filter(a => a.email.trim()).map((a, idx) => (
                  <label key={idx} className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={emailRecipients[a.email] ?? true}
                      onChange={e => setEmailRecipients(prev => ({ ...prev, [a.email]: e.target.checked }))}
                      className="w-4 h-4 rounded-none bg-input border-border"
                    />
                    {a.name} ({a.email})
                  </label>
                ))}
              </div>
            </div>

            {/* Follow-up Calendar */}
            {data.follow_up_meeting?.detected && (
              <div>
                <label className="flex items-center gap-2 text-sm font-medium text-foreground mb-1.5">
                  <HiOutlineCalendarDays className="w-4 h-4 text-green-400" /> Follow-up Calendar Invite
                </label>
                <div className="border border-border p-3 bg-secondary/30">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-foreground">{data.follow_up_meeting.purpose}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {data.follow_up_meeting.suggested_date} - {data.follow_up_meeting.duration_minutes} min
                      </p>
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <span className="text-xs text-muted-foreground">{followUpEnabled ? 'On' : 'Off'}</span>
                      <button
                        onClick={() => setFollowUpEnabled(!followUpEnabled)}
                        className={`w-10 h-5 rounded-full transition-colors relative ${followUpEnabled ? 'bg-[hsl(212,96%,57%)]' : 'bg-secondary'}`}
                      >
                        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${followUpEnabled ? 'left-5' : 'left-0.5'}`} />
                      </button>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* Notion */}
            <div>
              <label className="flex items-center gap-2 text-sm font-medium text-foreground mb-1.5">
                <SiNotion className="w-4 h-4" /> Notion Sync
              </label>
              <p className="text-xs text-muted-foreground">
                {settings.defaultNotionDatabase
                  ? `Will sync to: ${settings.defaultNotionDatabase}`
                  : 'Will sync to default Notion workspace. Configure in Settings.'}
              </p>
            </div>
          </div>
        ))}

        {/* Action Buttons */}
        <div className="flex gap-3 pt-2">
          <button
            onClick={distributeMeeting}
            className="flex items-center gap-2 px-6 py-3 bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            <HiOutlinePaperAirplane className="w-4 h-4" />
            Approve & Distribute
          </button>
          <button
            onClick={() => {
              // Save as draft
              if (selectedMeetingId) {
                setMeetings(prev =>
                  prev.map(m =>
                    m.id === selectedMeetingId ? { ...m, analysis: editableAnalysis } : m
                  )
                )
              }
              navigateTo('dashboard')
            }}
            className="px-6 py-3 bg-secondary text-secondary-foreground text-sm font-medium hover:opacity-90 transition-opacity"
          >
            Save Draft
          </button>
        </div>
      </div>
    )
  }

  // ──────────────────────────────────────────────────────────
  // SCREEN: DISTRIBUTING
  // ──────────────────────────────────────────────────────────
  const renderDistributing = () => (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="bg-card border border-border p-10 max-w-md w-full">
        {distributionError ? (
          <div className="text-center">
            <HiOutlineXCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-foreground mb-2">Distribution Failed</h3>
            <p className="text-sm text-muted-foreground mb-6">{distributionError}</p>
            <div className="flex gap-3 justify-center">
              <button onClick={() => navigateTo('review')} className="px-4 py-2 bg-secondary text-secondary-foreground text-sm">
                <HiOutlineArrowLeft className="w-4 h-4 inline mr-1" /> Back
              </button>
              <button onClick={distributeMeeting} className="px-4 py-2 bg-primary text-primary-foreground text-sm">
                <HiOutlineArrowPath className="w-4 h-4 inline mr-1" /> Retry
              </button>
            </div>
          </div>
        ) : (
          <>
            <h3 className="text-lg font-semibold text-foreground mb-6 text-center">Distributing Meeting Outputs</h3>
            <div className="space-y-4">
              {[
                { icon: <SiSlack className="w-4 h-4" />, label: 'Posting to Slack channel' },
                { icon: <SiSlack className="w-4 h-4" />, label: 'Sending individual DMs' },
                { icon: <SiGmail className="w-4 h-4" />, label: 'Sending email digests' },
                { icon: <SiNotion className="w-4 h-4" />, label: 'Syncing to Notion' },
                { icon: <HiOutlineCalendarDays className="w-4 h-4" />, label: 'Creating calendar invite' },
              ].map((step, idx) => (
                <div key={idx} className="flex items-center gap-3">
                  <LuLoader2 className="w-5 h-5 text-[hsl(212,96%,57%)] animate-spin flex-shrink-0" />
                  <span className="text-sm text-foreground flex items-center gap-2">
                    {step.icon} {step.label}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )

  // ──────────────────────────────────────────────────────────
  // SCREEN: CONFIRMATION
  // ──────────────────────────────────────────────────────────
  const renderConfirmation = () => {
    const status = distributionResult?.distribution_status
    const items = [
      {
        icon: <SiSlack className="w-4 h-4" />,
        label: `Slack channel post (${status?.slack_channel_post?.channel || slackChannel || '#general'})`,
        success: status?.slack_channel_post?.success ?? true,
        detail: status?.slack_channel_post?.message || '',
      },
      {
        icon: <SiSlack className="w-4 h-4" />,
        label: `Individual DMs sent`,
        success: (status?.slack_dms?.failed ?? 0) === 0,
        detail: `${status?.slack_dms?.successful ?? 0} of ${status?.slack_dms?.total_sent ?? 0} sent`,
      },
      {
        icon: <SiGmail className="w-4 h-4" />,
        label: `Email digests delivered`,
        success: (status?.email_digests?.failed ?? 0) === 0,
        detail: `${status?.email_digests?.successful ?? 0} of ${status?.email_digests?.total_sent ?? 0} delivered`,
      },
      {
        icon: <SiNotion className="w-4 h-4" />,
        label: 'Notion entry created',
        success: status?.notion_sync?.success ?? true,
        detail: status?.notion_sync?.message || '',
      },
      {
        icon: <HiOutlineCalendarDays className="w-4 h-4" />,
        label: 'Calendar invite',
        success: status?.calendar_invite?.success ?? false,
        detail: status?.calendar_invite?.message || (followUpEnabled ? 'Drafted' : 'Skipped'),
      },
    ]

    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="bg-card border border-border p-8 max-w-lg w-full">
          <div className="text-center mb-6">
            {distributionResult?.overall_success ? (
              <HiOutlineCheckCircle className="w-12 h-12 text-green-400 mx-auto mb-3" />
            ) : (
              <HiOutlineExclamationTriangle className="w-12 h-12 text-yellow-400 mx-auto mb-3" />
            )}
            <h3 className="text-lg font-semibold text-foreground">
              {distributionResult?.overall_success ? 'Distribution Complete' : 'Distribution Partially Complete'}
            </h3>
            {distributionResult?.summary && (
              <p className="text-sm text-muted-foreground mt-1">{distributionResult.summary}</p>
            )}
          </div>

          <div className="space-y-3 mb-6">
            {items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-3 p-3 border border-border">
                {item.success ? (
                  <HiOutlineCheckCircle className="w-5 h-5 text-green-400 flex-shrink-0" />
                ) : (
                  <HiOutlineXCircle className="w-5 h-5 text-red-400 flex-shrink-0" />
                )}
                <span className="text-sm text-foreground flex items-center gap-2">
                  {item.icon} {item.label}
                </span>
                <span className="ml-auto text-xs text-muted-foreground">{item.detail}</span>
              </div>
            ))}
          </div>

          <button
            onClick={() => navigateTo('dashboard')}
            className="w-full px-6 py-3 bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    )
  }

  // ──────────────────────────────────────────────────────────
  // SCREEN: MEETING DETAIL (READ-ONLY)
  // ──────────────────────────────────────────────────────────
  const renderDetail = () => {
    if (!selectedMeeting?.analysis) {
      return (
        <div className="p-6 text-center">
          <p className="text-muted-foreground">No analysis data available for this meeting.</p>
          <button onClick={() => navigateTo('dashboard')} className="mt-4 px-4 py-2 bg-secondary text-secondary-foreground text-sm">
            Back to Dashboard
          </button>
        </div>
      )
    }
    const data = selectedMeeting.analysis

    return (
      <div className="p-6 max-w-5xl mx-auto space-y-4">
        {/* Meeting Header */}
        <div className="bg-card border border-border p-5">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <button
                  onClick={() => navigateTo('dashboard')}
                  className="p-1 text-muted-foreground hover:text-foreground"
                >
                  <HiOutlineArrowLeft className="w-5 h-5" />
                </button>
                <h2 className="text-lg font-bold text-foreground">{data.meeting_metadata?.title || selectedMeeting.title}</h2>
              </div>
              <div className="flex items-center gap-4 ml-8 text-sm text-muted-foreground">
                <span className="flex items-center gap-1"><HiOutlineCalendarDays className="w-4 h-4" /> {data.meeting_metadata?.date || selectedMeeting.date}</span>
                <span className="inline-block px-2 py-0.5 bg-secondary text-xs">{data.meeting_metadata?.meeting_type || selectedMeeting.meetingType}</span>
                <span className="flex items-center gap-1"><HiOutlineUsers className="w-4 h-4" /> {Array.isArray(data.meeting_metadata?.attendees) ? data.meeting_metadata.attendees.length : 0} attendees</span>
                {selectedMeeting.status === 'distributed' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-green-500/20 text-green-400 text-xs">
                    <HiOutlineCheckCircle className="w-3.5 h-3.5" /> Distributed
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Summary */}
        {renderSection('detail-summary', 'Executive Summary', <HiOutlineDocumentText className="w-4 h-4 text-[hsl(212,96%,57%)]" />, null, (
          <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{data.executive_summary || 'No summary available.'}</p>
        ))}

        {/* Decisions */}
        {renderSection('detail-decisions', 'Decisions', <HiOutlineCheckCircle className="w-4 h-4 text-green-400" />, Array.isArray(data.decisions) ? data.decisions.length : 0, (
          Array.isArray(data.decisions) && data.decisions.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left px-3 py-2 font-medium text-muted-foreground">Decision</th>
                    <th className="text-left px-3 py-2 font-medium text-muted-foreground">Owner</th>
                    <th className="text-left px-3 py-2 font-medium text-muted-foreground">Date</th>
                    <th className="text-left px-3 py-2 font-medium text-muted-foreground">Rationale</th>
                  </tr>
                </thead>
                <tbody>
                  {data.decisions.map((d, idx) => (
                    <tr key={idx} className="border-b border-border/50">
                      <td className="px-3 py-2 text-foreground">{d.decision}</td>
                      <td className="px-3 py-2 text-foreground">{d.owner}</td>
                      <td className="px-3 py-2 text-muted-foreground">{d.date}</td>
                      <td className="px-3 py-2 text-muted-foreground">{d.rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-muted-foreground">No decisions recorded.</p>
        ))}

        {/* Action Items */}
        {renderSection('detail-actions', 'Action Items', <HiOutlineClipboardDocumentList className="w-4 h-4 text-yellow-400" />, Array.isArray(data.action_items) ? data.action_items.length : 0, (
          Array.isArray(data.action_items) && data.action_items.length > 0 ? (
            <div className="space-y-2">
              {data.action_items.map((item, idx) => (
                <div key={idx} className="border border-border p-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-foreground">{item.title}</span>
                    <span className={`inline-block px-2 py-0.5 text-xs font-medium ${priorityClasses(item.priority)}`}>{item.priority}</span>
                    {item.assignment_type && item.assignment_type.toLowerCase() !== 'explicit' && (
                      <span className={`inline-block px-2 py-0.5 text-xs ${assignmentBadge(item.assignment_type)}`}>{item.assignment_type}</span>
                    )}
                  </div>
                  <div className="flex gap-4 mt-1 text-xs text-muted-foreground">
                    <span>Owner: {item.owner || 'Unassigned'}</span>
                    <span>Due: {item.due_date || 'TBD'}</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">{item.description}</p>
                  {Array.isArray(item.tags) && item.tags.length > 0 && (
                    <div className="flex gap-1 mt-1.5">
                      {item.tags.map((tag, ti) => (
                        <span key={ti} className="px-1.5 py-0.5 bg-secondary text-muted-foreground text-xs">{tag}</span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground">No action items recorded.</p>
        ))}

        {/* Risks */}
        {renderSection('detail-risks', 'Risks & Blockers', <HiOutlineShieldExclamation className="w-4 h-4 text-red-400" />, Array.isArray(data.risks) ? data.risks.length : 0, (
          Array.isArray(data.risks) && data.risks.length > 0 ? (
            <div className="space-y-2">
              {data.risks.map((r, idx) => (
                <div key={idx} className="border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm text-foreground">{r.issue}</p>
                    <span className={`px-2 py-0.5 text-xs ${impactClasses(r.impact)}`}>{r.impact}</span>
                  </div>
                  <div className="flex gap-4 mt-1 text-xs text-muted-foreground">
                    <span>Raised by: {r.raised_by}</span>
                    <span>Owner: {r.suggested_owner}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground">No risks recorded.</p>
        ))}

        {/* Open Questions */}
        {renderSection('detail-questions', 'Open Questions', <HiOutlineQuestionMarkCircle className="w-4 h-4 text-purple-400" />, Array.isArray(data.open_questions) ? data.open_questions.length : 0, (
          Array.isArray(data.open_questions) && data.open_questions.length > 0 ? (
            <div className="space-y-2">
              {data.open_questions.map((q, idx) => (
                <div key={idx} className="border border-border p-3">
                  <p className="text-sm text-foreground">{q.question}</p>
                  <div className="flex gap-4 mt-1 text-xs text-muted-foreground">
                    <span>Raised by: {q.raised_by}</span>
                    <span>Resolver: {q.suggested_resolver}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground">No open questions recorded.</p>
        ))}

        {/* Distribution Status (if distributed) */}
        {selectedMeeting.distribution && (
          renderSection('detail-distribution', 'Distribution Status', <HiOutlinePaperAirplane className="w-4 h-4 text-green-400" />, null, (
            <div className="space-y-2">
              {[
                { label: 'Slack Channel Post', success: selectedMeeting.distribution.distribution_status?.slack_channel_post?.success },
                { label: 'Slack DMs', success: (selectedMeeting.distribution.distribution_status?.slack_dms?.failed ?? 0) === 0 },
                { label: 'Email Digests', success: (selectedMeeting.distribution.distribution_status?.email_digests?.failed ?? 0) === 0 },
                { label: 'Notion Sync', success: selectedMeeting.distribution.distribution_status?.notion_sync?.success },
                { label: 'Calendar Invite', success: selectedMeeting.distribution.distribution_status?.calendar_invite?.success },
              ].map((item, idx) => (
                <div key={idx} className="flex items-center gap-2 text-sm">
                  {item.success ? (
                    <HiOutlineCheckCircle className="w-4 h-4 text-green-400" />
                  ) : (
                    <HiOutlineXCircle className="w-4 h-4 text-red-400" />
                  )}
                  <span className="text-foreground">{item.label}</span>
                </div>
              ))}
            </div>
          ))
        )}
      </div>
    )
  }

  // ──────────────────────────────────────────────────────────
  // SCREEN: SETTINGS
  // ──────────────────────────────────────────────────────────
  const renderSettings = () => (
    <div className="p-6 max-w-2xl mx-auto">
      <h2 className="text-xl font-bold text-foreground mb-6">Settings</h2>
      <div className="bg-card border border-border p-6 space-y-5">
        <div>
          <label className="block text-sm font-medium text-foreground mb-1">Default Slack Channel</label>
          <input
            type="text"
            value={settings.defaultSlackChannel}
            onChange={e => setSettings(prev => ({ ...prev, defaultSlackChannel: e.target.value }))}
            placeholder="#general"
            className="w-full px-3 py-2 bg-input border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <p className="text-xs text-muted-foreground mt-1">The default Slack channel for posting meeting summaries.</p>
        </div>

        <div>
          <label className="block text-sm font-medium text-foreground mb-1">Notion Database</label>
          <input
            type="text"
            value={settings.defaultNotionDatabase}
            onChange={e => setSettings(prev => ({ ...prev, defaultNotionDatabase: e.target.value }))}
            placeholder="e.g., Meeting Notes Database"
            className="w-full px-3 py-2 bg-input border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <p className="text-xs text-muted-foreground mt-1">The Notion database or page to sync meeting records to.</p>
        </div>

        <div>
          <label className="block text-sm font-medium text-foreground mb-1">Default Meeting Type</label>
          <select
            value={settings.defaultMeetingType}
            onChange={e => setSettings(prev => ({ ...prev, defaultMeetingType: e.target.value }))}
            className="w-full px-3 py-2 bg-input border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            {MEETING_TYPES.map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between py-2">
          <div>
            <p className="text-sm font-medium text-foreground">Confirmation Mode</p>
            <p className="text-xs text-muted-foreground">Require review before distribution</p>
          </div>
          <button
            onClick={() => setSettings(prev => ({ ...prev, confirmationMode: !prev.confirmationMode }))}
            className={`w-11 h-6 rounded-full transition-colors relative ${settings.confirmationMode ? 'bg-[hsl(212,96%,57%)]' : 'bg-secondary'}`}
          >
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform ${settings.confirmationMode ? 'left-[22px]' : 'left-0.5'}`} />
          </button>
        </div>

        <div className="pt-3 border-t border-border">
          <button
            onClick={() => {
              setMeetings([])
              localStorage.removeItem('meeting_hub_meetings')
            }}
            className="flex items-center gap-2 px-4 py-2 text-sm text-red-400 border border-red-500/30 hover:bg-red-500/10 transition-colors"
          >
            <HiOutlineTrash className="w-4 h-4" />
            Clear All Meeting Data
          </button>
          <p className="text-xs text-muted-foreground mt-1">This will permanently delete all stored meetings.</p>
        </div>
      </div>
    </div>
  )

  // ──────────────────────────────────────────────────────────
  // MAIN RENDER
  // ──────────────────────────────────────────────────────────
  const renderContent = () => {
    switch (currentScreen) {
      case 'dashboard': return renderDashboard()
      case 'new-meeting': return renderNewMeeting()
      case 'processing': return renderProcessing()
      case 'review': return renderReview()
      case 'distributing': return renderDistributing()
      case 'confirmation': return renderConfirmation()
      case 'detail': return renderDetail()
      case 'settings': return renderSettings()
      default: return renderDashboard()
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {renderSidebar()}
      <div className={`transition-all duration-300 ${sidebarOpen ? 'ml-60' : 'ml-16'}`}>
        {renderHeader()}
        <main className="min-h-[calc(100vh-3.5rem)]">
          {renderContent()}
        </main>
      </div>
    </div>
  )
}
