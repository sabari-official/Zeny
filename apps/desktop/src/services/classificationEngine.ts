import { AIClassificationMetadata, CategoryKey, SubcategoryKey } from "../types";

export const CATEGORY_DEFINITIONS: Record<
  CategoryKey,
  {
    label: string;
    iconName: string;
    subcategories: Record<SubcategoryKey | string, string>;
  }
> = {
  career_and_professional: {
    label: "Career & Professional",
    iconName: "Briefcase",
    subcategories: {
      jobs_and_placements: "Jobs & Placements",
      interviews_and_assessments: "Interviews & Assessments",
      internships_and_training: "Internships & Training",
      freelance_and_clients: "Freelance & Clients",
    },
  },
  education_and_academics: {
    label: "Education & Academics",
    iconName: "GraduationCap",
    subcategories: {
      university_and_campus: "University & Campus",
      courses_and_certifications: "Courses & Certifications",
      exams_and_assignments: "Exams & Assignments",
    },
  },
  development_and_projects: {
    label: "Development & Projects",
    iconName: "Code2",
    subcategories: {
      github_and_reviews: "GitHub & Code Reviews",
      cicd_and_deployments: "CI/CD & Deployments",
      developer_communities: "Developer Communities",
    },
  },
  finance_and_billing: {
    label: "Finance & Billing",
    iconName: "CreditCard",
    subcategories: {
      invoices_and_receipts: "Invoices & Receipts",
      banking_and_wallets: "Banking & Wallets",
      subscriptions_and_bills: "Subscriptions & Bills",
    },
  },
  commerce_and_orders: {
    label: "Commerce & Orders",
    iconName: "ShoppingBag",
    subcategories: {
      purchases_and_orders: "Purchases & Orders",
      shipping_and_delivery: "Shipping & Delivery",
      promotions_and_offers: "Promotions & Offers",
    },
  },
  personal_and_social: {
    label: "Personal & Social",
    iconName: "Users",
    subcategories: {
      direct_correspondence: "Direct 1:1 Messages",
      social_networks: "Social Networks",
    },
  },
  security_and_system: {
    label: "Security & Accounts",
    iconName: "Shield",
    subcategories: {
      login_alerts_and_2fa: "Login Alerts & 2FA",
      permissions_and_oauth: "Permissions & OAuth",
    },
  },
};

export function humanizeCategorySlug(slug: string): string {
  return slug
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function classifyEmail(email: {
  subject?: string | null;
  snippet?: string | null;
  from_address?: string | null;
  from_name?: string | null;
  provider_labels?: string[];
}): AIClassificationMetadata {
  const subject = (email.subject || "").toLowerCase();
  const snippet = (email.snippet || "").toLowerCase();
  const fromAddr = (email.from_address || "").toLowerCase();
  const fromName = (email.from_name || "").toLowerCase();
  const fullText = `${subject} ${snippet} ${fromAddr} ${fromName}`;

  // 1. Check for Spam / Phishing / Suspicious signals
  const isSpam =
    fromAddr.includes("xyz") ||
    fromAddr.includes("top") ||
    fullText.includes("won a lottery") ||
    fullText.includes("transfer funds") ||
    fullText.includes("wire money") ||
    fullText.includes("unclaimed prize");

  if (isSpam) {
    return {
      category: "security_and_system",
      category_label: "Security & Accounts",
      subcategory: "permissions_and_oauth",
      subcategory_label: "Spam & Suspicious",
      intent: "Suspicious message flagged for review.",
      priority: "high",
      action_status: "review_needed",
      is_urgent: false,
      needs_reply_soon: false,
      is_action_required: false,
      is_spam_or_suspicious: true,
      risk_warning: "Mismatched or suspicious sender domain. External links blocked.",
      confidence: 0.65,
      evidence_quote: email.subject || "Flagged by security heuristic",
    };
  }

  // 2. Urgent & Action signals
  const isUrgent =
    fullText.includes("urgent") ||
    fullText.includes("immediate action") ||
    fullText.includes("expires in 24") ||
    fullText.includes("closing tonight") ||
    fullText.includes("due today") ||
    fullText.includes("last chance") ||
    fullText.includes("action required");

  const needsReplySoon =
    fullText.includes("confirm your availability") ||
    fullText.includes("let me know your") ||
    fullText.includes("waiting for your response") ||
    fullText.includes("please reply") ||
    fullText.includes("will you accept");

  const isActionReq =
    isUrgent ||
    needsReplySoon ||
    fullText.includes("register now") ||
    fullText.includes("complete your verification") ||
    fullText.includes("confirm registration");

  // 3. Career & Professional
  if (
    fromAddr.includes("naukri") ||
    fromAddr.includes("internshala") ||
    fromAddr.includes("hack2skill") ||
    fromAddr.includes("unstop") ||
    fromAddr.includes("linkedin") && fullText.includes("job") ||
    fullText.includes("internship") ||
    fullText.includes("placement drive") ||
    fullText.includes("interview") ||
    fullText.includes("quiz is open") ||
    fullText.includes("coding test")
  ) {
    let subcategory: SubcategoryKey = "jobs_and_placements";
    let intent = "Career and recruitment outreach.";

    if (fullText.includes("interview") || fullText.includes("quiz") || fullText.includes("test") || fullText.includes("assessment")) {
      subcategory = "interviews_and_assessments";
      intent = "Assessment or interview participation notice.";
    } else if (fullText.includes("internship") || fullText.includes("isp program") || fullText.includes("student partner")) {
      subcategory = "internships_and_training";
      intent = "Internship opportunity or student partner onboarding.";
    }

    return {
      category: "career_and_professional",
      category_label: "Career & Professional",
      subcategory,
      subcategory_label: CATEGORY_DEFINITIONS.career_and_professional.subcategories[subcategory],
      intent,
      priority: isUrgent ? "critical" : "high",
      action_status: isActionReq ? "action_required" : "review_needed",
      is_urgent: isUrgent,
      needs_reply_soon: needsReplySoon,
      is_action_required: isActionReq,
      is_spam_or_suspicious: false,
      deadline: isUrgent ? "Within 24-48 Hours" : undefined,
      confidence: 0.65,
      evidence_quote: email.subject || "Identified career communication",
    };
  }

  // 4. Education & Academics
  if (
    fromAddr.includes("dreamsunlocked") ||
    fromAddr.includes("coursera") ||
    fromAddr.includes("edx") ||
    fromAddr.includes(".edu") ||
    fullText.includes("course") ||
    fullText.includes("syllabus") ||
    fullText.includes("exam") ||
    fullText.includes("faculty")
  ) {
    return {
      category: "education_and_academics",
      category_label: "Education & Academics",
      subcategory: "courses_and_certifications",
      subcategory_label: "Courses & Certifications",
      intent: "Educational course progress update or campus alert.",
      priority: "normal",
      action_status: isActionReq ? "action_required" : "none",
      is_urgent: false,
      needs_reply_soon: false,
      is_action_required: isActionReq,
      is_spam_or_suspicious: false,
      confidence: 0.65,
      evidence_quote: email.subject || "Educational content",
    };
  }

  // 5. Development & Projects
  if (
    fromAddr.includes("github") ||
    fromAddr.includes("gitlab") ||
    fromAddr.includes("discord") ||
    fromAddr.includes("stackoverflow") ||
    fullText.includes("pull request") ||
    fullText.includes("commit") ||
    fullText.includes("ci/cd") ||
    fullText.includes("build")
  ) {
    const subcategory: SubcategoryKey =
      fromAddr.includes("discord")
        ? "developer_communities"
        : "github_and_reviews";

    return {
      category: "development_and_projects",
      category_label: "Development & Projects",
      subcategory,
      subcategory_label: CATEGORY_DEFINITIONS.development_and_projects.subcategories[subcategory],
      intent: "Technical project mention, code review, or dev community update.",
      priority: isUrgent ? "high" : "normal",
      action_status: isActionReq ? "action_required" : "none",
      is_urgent: isUrgent,
      needs_reply_soon: needsReplySoon,
      is_action_required: isActionReq,
      is_spam_or_suspicious: false,
      confidence: 0.65,
      evidence_quote: email.snippet || email.subject || "Developer activity",
    };
  }

  // 6. Security & Accounts
  if (
    fromAddr.includes("accounts.google") ||
    fromAddr.includes("security") ||
    fullText.includes("verification code") ||
    fullText.includes("password reset") ||
    fullText.includes("shared some google account data") ||
    fullText.includes("login alert")
  ) {
    return {
      category: "security_and_system",
      category_label: "Security & Accounts",
      subcategory: "permissions_and_oauth",
      subcategory_label: "Permissions & OAuth",
      intent: "Security credential update or OAuth access audit notification.",
      priority: "high",
      action_status: "review_needed",
      is_urgent: false,
      needs_reply_soon: false,
      is_action_required: true,
      is_spam_or_suspicious: false,
      confidence: 0.65,
      evidence_quote: email.subject || "Security notice",
    };
  }

  // 7. Finance & Billing
  if (
    fullText.includes("invoice") ||
    fullText.includes("receipt") ||
    fullText.includes("bill") ||
    fullText.includes("payment received") ||
    fullText.includes("subscription renewed")
  ) {
    return {
      category: "finance_and_billing",
      category_label: "Finance & Billing",
      subcategory: "invoices_and_receipts",
      subcategory_label: "Invoices & Receipts",
      intent: "Financial billing statement or transaction receipt.",
      priority: "normal",
      action_status: isActionReq ? "action_required" : "none",
      is_urgent: isUrgent,
      needs_reply_soon: false,
      is_action_required: isActionReq,
      is_spam_or_suspicious: false,
      confidence: 0.65,
      evidence_quote: email.subject || "Financial statement",
    };
  }

  // 8. Commerce & Orders
  if (
    fromAddr.includes("amazon") ||
    fromAddr.includes("flipkart") ||
    fullText.includes("order confirmed") ||
    fullText.includes("shipped") ||
    fullText.includes("discount") ||
    fullText.includes("sale")
  ) {
    const isPromo = fullText.includes("discount") || fullText.includes("sale");
    return {
      category: "commerce_and_orders",
      category_label: "Commerce & Orders",
      subcategory: isPromo ? "promotions_and_offers" : "purchases_and_orders",
      subcategory_label: isPromo ? "Promotions & Offers" : "Purchases & Orders",
      intent: isPromo ? "Commercial marketing discount." : "Order status or delivery update.",
      priority: "low",
      action_status: "none",
      is_urgent: false,
      needs_reply_soon: false,
      is_action_required: false,
      is_spam_or_suspicious: false,
      confidence: 0.65,
      evidence_quote: email.subject || "Commerce message",
    };
  }

  // Default: Personal & Social Direct Correspondence
  return {
    category: "personal_and_social",
    category_label: "Personal & Social",
    subcategory: fromAddr.includes("reddit") || fromAddr.includes("linkedin")
      ? "social_networks"
      : "direct_correspondence",
    subcategory_label: fromAddr.includes("reddit") || fromAddr.includes("linkedin")
      ? "Social Networks"
      : "Direct 1:1 Messages",
    intent: "Direct correspondence or community communication.",
    priority: "normal",
    action_status: needsReplySoon ? "reply_needed" : "none",
    is_urgent: false,
    needs_reply_soon: needsReplySoon,
    is_action_required: false,
    is_spam_or_suspicious: false,
    confidence: 0.65,
    evidence_quote: email.subject || "General correspondence",
  };
}
