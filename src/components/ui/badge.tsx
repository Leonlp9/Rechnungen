import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  // Status ist ein Punkt mit Wort. Farbe trägt nur der Punkt bzw. die Schrift,
  // nie eine Fläche. Mit eigenem Symbol entfällt der Punkt.
  "group/badge inline-flex w-fit shrink-0 items-center gap-1.5 text-sm font-medium whitespace-nowrap before:size-2 before:shrink-0 before:rounded-full before:bg-current has-[svg]:before:hidden [&>svg]:pointer-events-none [&>svg]:size-3.5!",
  {
    variants: {
      variant: {
        default: "text-primary",
        secondary: "text-foreground",
        destructive: "text-destructive",
        outline: "text-muted-foreground",
        ghost: "text-muted-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
