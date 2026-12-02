import type { Metadata } from 'next';
import NavigationSidebar from '@/components/common/NavigationSidebar';
import PageHeader from '@/components/common/PageHeader';
import RetentionReportInteractive from './components/RetentionReportInteractive';

export const metadata: Metadata = {
  title: 'Retención de Clientas Nuevas - Citalia',
  description: 'Cuántas clientas nuevas vuelven, cuánto gastan y cuáles no han regresado.',
};

export default function RetentionReportPage() {
  return (
    <div className="min-h-screen bg-background">
      <NavigationSidebar />

      <main className="md:ml-[280px] min-h-screen">
        <PageHeader
          title="Retención de Clientas Nuevas"
          breadcrumbItems={[
            { label: 'Inicio', href: '/main-dashboard' },
            { label: 'Retención de Clientas Nuevas', href: '/retention-report' },
          ]}
        />

        <div className="p-6">
          <RetentionReportInteractive />
        </div>
      </main>
    </div>
  );
}
