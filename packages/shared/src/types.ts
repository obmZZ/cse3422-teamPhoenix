/**
 * Shared client-facing DTOs. Camel-cased payloads are produced by the API
 * mapper functions; database rows are never sent directly to the browser.
 */
import type {
  AccountStatus,
  ContentStatus,
  EvaluationVerdict,
  FacultyStatus,
  FeedSort,
  PostType,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  UserRole,
} from './constants.js';

export interface PublicUser {
  id: string;
  handle: string;
  displayName: string;
  role: UserRole;
  facultyStatus: FacultyStatus;
  bio: string | null;
  department: Pick<Department, 'id' | 'name' | 'code'> | null;
  academicSession: Pick<AcademicSession, 'id' | 'name' | 'term' | 'year'> | null;
  joinedAt: string;
}

export interface CurrentUser extends PublicUser {
  /** Tenant scope for writes; never used for public profile rendering. */
  universityId: string;
  email: string;
  /** Returned only to the authenticated owner or an administrator review queue. */
  studentId: string | null;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  permissions: {
    canParticipate: boolean;
    canModerate: boolean;
    canAdminister: boolean;
    canFacultyVerify: boolean;
  };
  unreadNotifications: number;
}

export interface Department {
  id: string;
  universityId: string;
  name: string;
  code: string;
  slug: string;
  description: string | null;
  subjectCount?: number;
}

export interface AcademicSession {
  id: string;
  universityId: string;
  name: string;
  term: string;
  year: number;
  isCurrent: boolean;
}

export interface Subject {
  id: string;
  slug: string;
  code: string;
  name: string;
  description: string | null;
  department: Pick<Department, 'id' | 'name' | 'code'>;
  postCount?: number;
  questionCount?: number;
  followerCount?: number;
}

export interface PostImage {
  id: string;
  url: string;
  thumbUrl: string;
  altText: string;
  width: number;
  height: number;
  mimeType: string;
}

export interface PostSummary {
  id: string;
  type: PostType;
  title: string;
  excerpt: string;
  author: Pick<PublicUser, 'id' | 'handle' | 'displayName' | 'role' | 'facultyStatus'>;
  subject: Pick<Subject, 'id' | 'slug' | 'code' | 'name'>;
  academicSession: Pick<AcademicSession, 'id' | 'name' | 'term' | 'year'> | null;
  images: PostImage[];
  tags: string[];
  upvoteCount: number;
  commentCount: number;
  answerCount: number;
  hasUpvoted: boolean;
  isAccepted: boolean;
  hasFacultyVerifiedAnswer: boolean;
  status: ContentStatus;
  isEdited: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PostDetail extends PostSummary {
  body: string;
  acceptedAnswerId: string | null;
  canEdit: boolean;
  canModerate: boolean;
  acceptedAnswer: Answer | null;
  answers: Answer[];
  comments: Comment[];
}

export interface Answer {
  id: string;
  body: string;
  author: AuthorSummary;
  postId: string;
  status: ContentStatus;
  isAccepted: boolean;
  isFacultyVerified: boolean;
  facultyVerifiedAt: string | null;
  facultyVerifiedBy: AuthorSummary | null;
  facultyVerificationNote: string | null;
  evaluation: {
    correctCount: number;
    incorrectCount: number;
    currentUserVerdict: EvaluationVerdict | null;
    currentUserExplanation: string | null;
    canEvaluate: boolean;
  };
  isEdited: boolean;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  canFacultyVerify: boolean;
  canAccept: boolean;
}

export interface Comment {
  id: string;
  body: string;
  author: AuthorSummary;
  status: ContentStatus;
  createdAt: string;
  canEdit: boolean;
  canDelete: boolean;
}

export interface AuthorSummary {
  id: string;
  handle: string;
  displayName: string;
  role: UserRole;
  facultyStatus: FacultyStatus;
}

export interface FeedResponse {
  posts: PostSummary[];
  pagination: Pagination;
  feed: FeedSort;
}

export interface ProfileStats {
  posts: number;
  answers: number;
  comments: number;
  upvotesReceived: number;
  acceptedAnswers: number;
  facultyVerifiedAnswers: number;
}

export interface ProfileResponse {
  user: PublicUser;
  stats: ProfileStats;
}

export interface ProfileAnswer {
  id: string;
  excerpt: string;
  postId: string;
  postTitle: string;
  postType: PostType;
  subject: Pick<Subject, 'id' | 'slug' | 'code' | 'name'>;
  isAccepted: boolean;
  isFacultyVerified: boolean;
  correctCount: number;
  createdAt: string;
}

export interface NotificationPage {
  notifications: Notification[];
  unreadCount: number;
}

export interface AcademicStructure {
  university: { id: string; name: string; slug: string };
  departments: Department[];
  sessions: AcademicSession[];
  subjects: Subject[];
}

export interface OverviewResponse {
  stats: {
    members: number;
    posts: number;
    answers: number;
    subjects: number;
    facultyVerified: number;
  };
  featured: PostSummary[];
  subjects: Subject[];
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Notification {
  id: string;
  type: string;
  message: string;
  postId: string | null;
  postTitle: string | null;
  actor: AuthorSummary | null;
  isRead: boolean;
  createdAt: string;
}

export interface Report {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  targetPreview: string;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  targetStatus: ContentStatus | null;
  postId: string | null;
  reporter: AuthorSummary;
  reviewedBy: AuthorSummary | null;
  reviewedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
}

export interface AdminFaculty {
  id: string;
  handle: string;
  displayName: string;
  email: string;
  role: UserRole;
  facultyStatus: FacultyStatus;
  department: string | null;
  createdAt: string;
  lastReviewNote: string | null;
}

export interface AdminStudent {
  id: string;
  handle: string;
  displayName: string;
  email: string;
  studentId: string;
  accountStatus: AccountStatus;
  department: string | null;
  createdAt: string;
  emailVerifiedAt: string | null;
}

export interface AdminStats {
  students: number;
  pendingStudents: number;
  posts: number;
  answers: number;
  openReports: number;
  faculty: number;
  comments: number;
}

export interface AuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actor: AuthorSummary | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}
