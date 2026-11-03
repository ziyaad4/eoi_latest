import Icon, { type IconName } from "./Icon";

type Tone = "neutral" | "info" | "warning" | "success" | "danger";

const statusMap: Record<string, { tone: Tone; icon: IconName }> = {
  // Neutral: drafts and generic pending states
  DRAFT: { tone: "neutral", icon: "circle" },
  PENDING: { tone: "neutral", icon: "clock" },
  LINK_CREATED: { tone: "neutral", icon: "link" },
  INACTIVE: { tone: "neutral", icon: "circle" },
  CLOSED: { tone: "neutral", icon: "circle" },
  RELEASED: { tone: "neutral", icon: "circle" },

  // Informational: submitted or actively progressing
  NEW: { tone: "info", icon: "info" },
  CONTACTED: { tone: "info", icon: "info" },
  EOI_CREATED: { tone: "info", icon: "info" },
  SUBMITTED: { tone: "info", icon: "info" },
  PAYMENT_RECEIVED: { tone: "info", icon: "info" },

  // Waiting on a next step
  PAYMENT_PENDING: { tone: "warning", icon: "clock" },
  KYC_PENDING: { tone: "warning", icon: "clock" },
  ALLOTMENT_PENDING: { tone: "warning", icon: "clock" },
  HOLD: { tone: "warning", icon: "clock" },
  DISCUSSION_HOLD: { tone: "warning", icon: "clock" },
  MANAGEMENT_HOLD: { tone: "warning", icon: "clock" },
  SALES_MANAGER_HOLD: { tone: "warning", icon: "clock" },

  // Completed / verified
  PAYMENT_REALIZED: { tone: "success", icon: "check" },
  ALLOTTED: { tone: "success", icon: "check" },
  BOOKED: { tone: "success", icon: "check" },
  APPROVED: { tone: "success", icon: "check" },
  PAID: { tone: "success", icon: "check" },
  AVAILABLE: { tone: "success", icon: "check" },
  COMPLETED: { tone: "success", icon: "check" },
  ACTIVE: { tone: "success", icon: "check" },
  CONVERTED: { tone: "success", icon: "check" },
  SELECTED: { tone: "success", icon: "check" },
  SOLD: { tone: "success", icon: "check" },
  REFUNDED: { tone: "success", icon: "check" },

  // Failed or stopped
  FAILED: { tone: "danger", icon: "x" },
  EXPIRED: { tone: "danger", icon: "x" },
  REJECTED: { tone: "danger", icon: "x" },
  CANCELLED: { tone: "danger", icon: "x" },
};

function humanize(value: string) {
  const text = value.replaceAll("_", " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Status always includes an icon and readable label; color is supplementary. */
export default function StatusChip({
  status,
  fallback = "Not recorded",
}: {
  status?: string | null;
  fallback?: string;
}) {
  if (!status) {
    return (
      <span className="badge status-chip" data-tone="neutral">
        <Icon name="circle" size={14} />
        <span>{fallback}</span>
      </span>
    );
  }

  const config = statusMap[status.toUpperCase()] ?? {
    tone: "neutral" as const,
    icon: "circle" as const,
  };

  return (
    <span className={`badge status-chip status-chip-${config.tone}`}>
      <Icon name={config.icon} size={14} />
      <span>{humanize(status)}</span>
    </span>
  );
}
