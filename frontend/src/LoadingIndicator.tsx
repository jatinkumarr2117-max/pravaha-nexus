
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
  const normalizedSize =
    size === "sm" ? "small" :
    size === "md" ? "medium" :
    size === "lg" ? "large" : size;

  if (fullScreen) {
    return (
      <motion.div
        className="nx-loading-screen"
        role="status"
        aria-live="assertive"
        aria-label={label}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
      >
        <div className="nx-loading-screen-center">
          <motion.div
            className="nx-loading-glass-orb"
            animate={{ rotate: 360 }}
            transition={{
              duration: 2.8,
              repeat: Infinity,
              ease: "linear",
            }}
          >
            <span className="nx-orb-ring nx-orb-ring-one" />
            <span className="nx-orb-ring nx-orb-ring-two" />
            <span className="nx-orb-ring nx-orb-ring-three" />
            <motion.div
              className="nx-loading-orb-core"
              animate={{
                scale: [1, 1.12, 1],
                boxShadow: [
                  "0 0 20px rgba(60,220,190,.2)",
                  "0 0 55px rgba(60,220,190,.65)",
                  "0 0 20px rgba(60,220,190,.2)",
                ],
              }}
              transition={{ duration: 1.8, repeat: Infinity }}
            >
              <Activity size={38} strokeWidth={1.7} />
            </motion.div>
          </motion.div>

          <motion.div
            className="nx-loading-overlay-label"
            animate={{ opacity: [0.55, 1, 0.55] }}
            transition={{ duration: 2, repeat: Infinity }}
          >
            {label}
          </motion.div>

          {detail && (
            <div className="nx-loading-overlay-detail">{detail}</div>
          )}

          <div className="nx-loading-overlay-track">
            <motion.span
              animate={{ x: ["-100%", "250%"] }}
              transition={{
                duration: 1.5,
                repeat: Infinity,
                ease: "easeInOut",
              }}
            />
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <div
      className={`nx-loading-indicator nx-loading-${normalizedSize}`}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <motion.div
        className="nx-loading-orbit"
        animate={{ rotate: 360 }}
        transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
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
            transition={{ duration: 1.5, repeat: Infinity }}
          />
        </div>
      </div>
    </div>
  );
}
