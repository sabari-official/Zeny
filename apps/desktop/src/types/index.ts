export type CategoryKey =
  | "career_and_professional"
  | "education_and_academics"
  | "development_and_projects"
  | "finance_and_billing"
  | "commerce_and_orders"
  | "personal_and_social"
  | "security_and_system";

export type SubcategoryKey =
  // Career & Professional
  | "jobs_and_placements"
  | "interviews_and_assessments"
  | "internships_and_training"
  | "freelance_and_clients"
  // Education & Academics
  | "university_and_campus"
  | "courses_and_certifications"
  | "exams_and_assignments"
  // Development & Projects
  | "github_and_reviews"
  | "cicd_and_deployments"
  | "developer_communities"
  // Finance & Billing
  | "invoices_and_receipts"
  | "banking_and_wallets"
  | "subscriptions_and_bills"
  // Commerce & Orders
  | "purchases_and_orders"
  | "shipping_and_delivery"
  | "promotions_and_offers"
  // Personal & Social
  | "direct_correspondence"
  | "social_networks"
  // Security & System
  | "login_alerts_and_2fa"
  | "permissions_and_oauth";

export interface AIClassificationMetadata {
  category: CategoryKey | string;
  category_label: string;
  subcategory: SubcategoryKey | string;
  subcategory_label: string;
  intent: string;
  priority: "critical" | "high" | "normal" | "low";
  action_status: "action_required" | "reply_needed" | "review_needed" | "none";
  is_urgent: boolean;
  needs_reply_soon: boolean;
  is_action_required: boolean;
  is_spam_or_suspicious: boolean;
  risk_warning?: string;
  deadline?: string;
  confidence: number;
  evidence_quote?: string;
}

export interface CategorySummaryItem {
  category: string;
  label: string;
  emoji: string;
  total_count: number;
  unread_count: number;
  urgent_count: number;
}

export interface AccountItem {
  id: string;
  email_address: string;
  display_name?: string;
  status: string;
  color: string;
  granted_scopes?: string[];
}

export interface EmailItem {
  id: string;
  account_id: string;
  account_email: string;
  account_color: string;
  thread_id: string;
  from_name: string;
  from_address: string;
  subject: string;
  snippet: string;
  internal_date: string;
  is_unread: boolean;
  is_starred: boolean;
  provider_labels: string[];
  body_text?: string | null;
  body_html_sanitized?: string | null;
  recipients?: Array<{ type: string; name: string | null; address: string }>;
  attachments?: Array<{
    id: string;
    filename: string;
    mime_type: string;
    size_bytes: number;
    download_status?: string;
    is_cached?: boolean;
  }>;
  category?: "primary" | "promotions" | "social" | "updates";
  is_new?: boolean;
  classification?: AIClassificationMetadata;
  summary?: string;
  suggested_replies?: string[];
}

export interface ProcessingJobItem {
  id: string;
  job_type: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled" | "interrupted";
  progress_current: number;
  progress_total: number;
  trigger_source: string;
  created_at: string;
  safe_error_message?: string;
}

export interface AssistantActionProposal {
  id: string;
  action_type: "create_task" | "draft_reply" | "search_mailbox";
  title: string;
  payload: Record<string, unknown>;
  status?: "proposed" | "executed";
}

export interface AssistantMessageItem {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  sources?: Array<{
    email_id: string;
    thread_id?: string;
    account_id: string;
    subject: string;
    excerpt: string;
    cited?: boolean;
  }>;
  uncertainty?: boolean;
  model?: string;
  actions?: AssistantActionProposal[];
}

export type AssistantContextMode =
  | "selected_email"
  | "search_imported_emails";

export interface ThreadMessageItem {
  id: string;
  gmail_account_id: string;
  thread_id: string;
  from_name: string | null;
  from_address: string;
  subject: string | null;
  snippet: string | null;
  internal_date: string;
  is_unread: boolean;
  is_starred: boolean;
  provider_labels: string[];
  body_text?: string | null;
  body_html_sanitized?: string | null;
  recipients?: Array<{ type: string; name: string | null; address: string }>;
  attachments?: Array<{
    id: string;
    filename: string;
    mime_type: string;
    size_bytes: number;
    download_status?: string;
    is_cached?: boolean;
  }>;
}

export interface ThreadResponse {
  id: string;
  gmail_thread_id: string;
  subject_normalized: string | null;
  messages: ThreadMessageItem[];
}
