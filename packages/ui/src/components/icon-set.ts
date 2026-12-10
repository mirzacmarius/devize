// Devize's fixed icon vocabulary (Lucide, 1.5px stroke from globals.css).
// Use the same icon for the same meaning everywhere; `AI` means AI only.
// Each icon is its own export, so a page ships only the icons it shows;
// icons.tsx gathers them as `Icons`.
export {
  Bell as Notifications,
  BookOpen as Catalog,
  Calculator as Calculation,
  ChartColumn as Reports,
  Check,
  Check as Verified,
  // A Proces-verbal de recepție.
  ClipboardCheck as Reception,
  // Situații de lucrări: what was executed, period by period.
  ClipboardList as Progress,
  Copy,
  Ellipsis as More,
  FileCheck as NormAdded,
  FileSpreadsheet as OfficialForms,
  FileText as Deviz,
  HardHat as Rates,
  History as Activity,
  House as Worksite,
  Layers as Resources,
  LayoutDashboard as Home,
  List as Articles,
  Loader2 as Loader,
  LogOut as SignOut,
  Menu,
  ReceiptText as Invoice,
  RefreshCw as PriceSync,
  Ruler as Survey,
  Settings,
  Sheet as Spreadsheet,
  ShieldCheck as Admin,
  Sparkles as AI,
  Store as Producers,
  Tags as Prices,
  TriangleAlert as Problem,
  UserPlus as Assign,
  Users as Clients,
} from "lucide-react";
