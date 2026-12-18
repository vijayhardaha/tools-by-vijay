import type { JSX, ReactNode } from 'react';

import { Footer } from '@/components/footer/Footer';
import { Header } from '@/components/header/Header';
import { ScrollToTop } from '@/components/ui/scroll-to-top';

/**
 * Props for the PageLayout component.
 *
 * @type {PageLayoutProps}
 * @property {ReactNode} children - The content to display within the layout
 */
interface PageLayoutProps {
  children: ReactNode;
}

/**
 * PageLayout component that provides a consistent layout structure
 * with a header, main content area, and footer.
 *
 *  @param {PageLayoutProps} props - The props for the component.
 *
 * @returns {JSX.Element} The rendered layout component.
 */
export function PageLayout({ children }: PageLayoutProps): JSX.Element {
  return (
    <div>
      {/* Skip to main content link for keyboard and screen reader users */}
      <a
        href="#main-content"
        className="focus-visible:ring-ring/50 border-primary bg-primary text-primary-foreground fixed top-4 left-4 z-100 inline-flex w-fit -translate-y-16 items-center justify-center rounded-md border px-4 py-2 text-sm font-semibold shadow-md transition-transform focus:translate-y-0 focus-visible:ring-[3px] focus-visible:outline-none"
      >
        Skip to main content
      </a>

      <Header />
      <main id="main-content" className="min-h-160 overflow-x-hidden pt-8 pb-16">
        {children}
      </main>
      <Footer />
      <ScrollToTop />
    </div>
  );
}
