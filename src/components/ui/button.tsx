import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5e6ad2]/70 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-[#e4f222] text-[#030404] shadow-[0_5px_2px_rgba(0,0,0,0.01),0_3px_2px_rgba(0,0,0,0.04),0_1px_1px_rgba(0,0,0,0.07),0_0_1px_rgba(0,0,0,0.08)] hover:bg-[#f0fb4f]",
        glass: "border border-[#f7f8f8] bg-transparent text-[#f7f8f8] hover:bg-[#f7f8f8]/5",
      },
      size: {
        default: "h-9 px-4 py-2",
        pill: "rounded-full px-4 py-1.5",
        hero: "h-10 rounded-md px-5 py-2 text-sm",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";

    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);

Button.displayName = "Button";

export { Button, buttonVariants };
