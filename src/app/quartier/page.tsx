import type { Metadata } from 'next';
import Quartier from '@/components/quartier/Quartier';

/**
 * Prototype de la future page d'accueil en scrollytelling : la ville des
 * logiciels. Hors sitemap et non indexé tant qu'il n'est pas validé.
 */
export const metadata: Metadata = {
  title: 'Le quartier — Valentin Marot',
  description: "Une visite en 3D des logiciels que je construis et fais tourner pour des commerces et des associations.",
  robots: { index: false, follow: false },
};

export default function QuartierPage() {
  return <Quartier />;
}
