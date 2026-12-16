import type { ComponentProps } from "react";
import * as Slot from "@radix-ui/react-slot";
import { IconSizeContext } from "@/lib/ink/react";
import { cn } from "@/lib/utils";

type BadgeProps = ComponentProps<"span"> & {
  asChild?: boolean;
  tone?: "neutral" | "yellow" | "mint" | "lilac" | "peach" | "blue";
};

function Badge({
  asChild = false,
  tone = "neutral",
  className,
  ...props
}: BadgeProps) {
  const Component = asChild ? Slot.Root : "span";
  return (
    <IconSizeContext value={13}>
      <Component
        data-slot="badge"
        data-tone={tone}
        className={cn(
          "inline-flex w-fit shrink-0 items-center gap-1 whitespace-nowrap",
          className,
        )}
        {...props}
      />
    </IconSizeContext>
  );
}

export { Badge };
