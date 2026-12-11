import {
  FolderArchive,
  FilePlus,
  FileDown,
  FileText,
  ImageDown,
  Layers,
  Scaling,
} from "lucide-react";
import type { ToolIconKey } from "@/lib/tools";

interface ToolIconProps {
  icon: ToolIconKey;
  className?: string;
}

export function ToolIcon({ icon, className = "h-5 w-5" }: ToolIconProps) {
  switch (icon) {
    case "image-pack":
      return <FolderArchive className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "pdf-compress":
      return <FileDown className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "pdf-make":
      return <FilePlus className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "pdf-merge":
      return <Layers className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "image-compress":
      return <ImageDown className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "image-resize":
      return <Scaling className={className} strokeWidth={1.75} aria-hidden="true" />;
    case "word-count":
      return <FileText className={className} strokeWidth={1.75} aria-hidden="true" />;
  }
}
