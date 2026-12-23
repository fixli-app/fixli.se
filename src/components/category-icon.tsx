import {
  AppWindow, Armchair, Bug, Car, Dog, Droplets, GraduationCap, Hammer, KeyRound, Laptop, PaintRoller, PartyPopper,
  Plug, Shapes, Smartphone, SprayCan, Trees, Truck, Wrench, type LucideProps,
} from "lucide-react";

const icons: Record<string, React.ComponentType<LucideProps>> = {
  "stad-hemvard": SprayCan,
  "tradgard-utemiljo": Trees,
  "djur-husdjur": Dog,
  "flytt-transport": Truck,
  montering: Armchair,
  smafix: Wrench,
  "maleri-tapetsering": PaintRoller,
  "snickeri-bygg": Hammer,
  "it-teknik": Laptop,
  "laxhjalp-lektioner": GraduationCap,
  "fordon-maskin": Car,
  fonsterputs: AppWindow,
  "fest-event": PartyPopper,
  "sociala-medier": Smartphone,
  "las-sakerhet": KeyRound,
  skadedjur: Bug,
  "ror-vvs": Droplets,
  "el-installation": Plug,
};

export function CategoryIcon({ slug, ...props }: { slug?: string } & LucideProps) {
  const Icon = icons[slug ?? ""] ?? Shapes;
  return <Icon aria-hidden {...props} />;
}
