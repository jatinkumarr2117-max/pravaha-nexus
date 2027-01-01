import { motion } from "framer-motion";
import { Activity } from "lucide-react";

type Props = {
  label?: string;
  detail?: string;
  size?: "sm" | "md" | "lg" | "small" | "medium" | "large";
  fullScreen?: boolean;
};

export default function LoadingIndicator({
  label = "Processing request",
  detail,
  size = "medium",
  fullScreen = false,
}: Props) {
  const normalizedSize = size === "sm" ? "small" : size === "md" ? "medium" : size === "lg" ? "large" : size;

  const content = (
    <div
      className={`nx-loading-indicator nx-loading-${normalizedSize}`}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <motion.div
        className="nx-loading-orbit"
        animate={{ rotate: 360 }}
        transition={{
          duration: 2,
          repeat: Infinity,
          ease: "linear",
        }}
      >
        <span className="nx-loading-orbit-dot" />
        <span className="nx-loading-orbit-dot second" />
      </motion.div>

      <div className="nx-loading-core">
        <Activity />
      </div>

      <div className="nx-loading-copy">
        <strong>{label}</strong>
        {detail && <span>{detail}</span>}

        <div className="nx-loading-progress">
          <motion.span
            animate={{ x: ["-100%", "230%"] }}
            transition={{
              duration: 1.5,
              repeat: Infinity,
              ease: "easeInOut",
            }}
          />
        </div>
      </div>
    </div>
  );

  if (!fullScreen) return content;

  return (
    <div className="nx-loading-screen">
      <div className="nx-loading-brand">
        <span><Activity size={22} /></span>
        <div>
          <b>PRAVAHA <i>NEXUS</i></b>
          <small>INDUSTRIAL RESOURCE INTELLIGENCE</small>
        </div>
      </div>

      <div className="nx-loading-screen-center">
        {content}
        <span className="nx-loading-caption">
          ESTABLISHING SECURE WORKSPACE CONNECTION
        </span>
      </div>
    </div>
  );
}

