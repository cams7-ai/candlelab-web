import type { ButtonHTMLAttributes } from "react";
import { Icon, type IconName } from "./Icon";

type IconButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "children"
> & {
  label: string;
  icon: IconName;
  spin?: boolean;
};

export function IconButton({
  label,
  icon,
  spin = false,
  className = "",
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={`icon-button ${className}`.trim()}
    >
      <Icon name={icon} spin={spin} standalone />
    </button>
  );
}
