import { BrandAvatar } from "@/components/common/Logo";
import { cn } from "@/lib/utils";
import { useGateHubAssistant } from "./gateHubAssistantContext";

export function GateHubAssistantLauncher({
  compact,
  variant = "default",
}: {
  compact?: boolean;
  variant?: "default" | "landing";
}) {
  const { open } = useGateHubAssistant();

  if (compact || variant === "landing") {
    return (
      <button
        type="button"
        onClick={() => open()}
        className={cn(
          "gatehub-assistant-fab",
          variant === "landing" && "gatehub-assistant-fab--landing"
        )}
        aria-label="Open THE GATEHUB Assistant"
      >
        <BrandAvatar size={variant === "landing" ? 48 : 44} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => open()}
      className="gatehub-assistant-launcher flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full bg-primary text-primary-foreground shadow-lg hover:shadow-xl hover:opacity-95 transition-all whitespace-nowrap"
      aria-label="Open THE GATEHUB Assistant"
    >
      <BrandAvatar size={32} />
      <span className="text-sm font-medium hidden sm:inline">Ask Assistant</span>
    </button>
  );
}
