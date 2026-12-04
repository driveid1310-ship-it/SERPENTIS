import React from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  BarChart3,
  Bell,
  Bot,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Cloud,
  CloudRain,
  Compass,
  Droplets,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  Flame,
  Gauge,
  Globe,
  Heart,
  HelpCircle,
  Home,
  Image as ImageIcon,
  Info,
  Landmark,
  Layers,
  Lock,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Moon,
  Navigation,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Share2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Thermometer,
  ThumbsUp,
  Trash2,
  Trees,
  TrendingUp,
  Trophy,
  User,
  Users,
  Utensils,
  Volume2,
  Wind,
  X,
  Zap,
  type LucideProps,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { IconSizes } from '../../theme/themes';

const ICON_MAP = {
  activity: Activity,
  'alert-circle': AlertCircle,
  'alert-triangle': AlertTriangle,
  'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight,
  'arrow-up': ArrowUp,
  award: Award,
  'bar-chart': BarChart3,
  bell: Bell,
  bot: Bot,
  building: Building2,
  camera: Camera,
  check: Check,
  'check-circle': CheckCircle2,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'chevron-up': ChevronUp,
  clock: Clock,
  cloud: Cloud,
  'cloud-rain': CloudRain,
  compass: Compass,
  droplets: Droplets,
  eye: Eye,
  'eye-off': EyeOff,
  'external-link': ExternalLink,
  'file-text': FileText,
  flame: Flame,
  gauge: Gauge,
  globe: Globe,
  heart: Heart,
  'help-circle': HelpCircle,
  home: Home,
  image: ImageIcon,
  info: Info,
  landmark: Landmark,
  layers: Layers,
  lock: Lock,
  'log-out': LogOut,
  'map-pin': MapPin,
  menu: Menu,
  'message-square': MessageSquare,
  moon: Moon,
  navigation: Navigation,
  palette: Palette,
  phone: Phone,
  plus: Plus,
  'refresh-cw': RefreshCw,
  search: Search,
  send: Send,
  'share-2': Share2,
  shield: Shield,
  'shield-alert': ShieldAlert,
  'shield-check': ShieldCheck,
  sliders: SlidersHorizontal,
  sparkles: Sparkles,
  star: Star,
  sun: Sun,
  thermometer: Thermometer,
  'thumbs-up': ThumbsUp,
  'trash-2': Trash2,
  trees: Trees,
  'trending-up': TrendingUp,
  trophy: Trophy,
  user: User,
  users: Users,
  utensils: Utensils,
  'volume-2': Volume2,
  wind: Wind,
  x: X,
  zap: Zap,
} as const;

export type AppIconName = keyof typeof ICON_MAP;
export type AppIconSize = keyof typeof IconSizes | number;

export interface AppIconProps {
  name: AppIconName;
  size?: AppIconSize;
  color?: string;
  strokeWidth?: number;
  fill?: string;
}

export default function AppIcon({
  name,
  size = 'md',
  color,
  strokeWidth = 1.85,
  fill = 'none',
}: AppIconProps) {
  const { theme } = useTheme();
  const IconComponent = ICON_MAP[name] as React.ComponentType<LucideProps>;
  const resolvedSize = typeof size === 'number' ? size : IconSizes[size];
  const resolvedColor = color ?? theme.colors.text;

  return (
    <IconComponent
      size={resolvedSize}
      color={resolvedColor}
      strokeWidth={strokeWidth}
      fill={fill}
    />
  );
}

