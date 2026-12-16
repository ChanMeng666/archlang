import type { DetailedHTMLProps, HTMLAttributes } from "react";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "arch-plan": DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { level?: string; theme?: string };
    }
  }
}
