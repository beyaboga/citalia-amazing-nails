import type { Metadata } from 'next';
import NavigationSidebar from '@/components/common/NavigationSidebar';
import PageHeader from '@/components/common/PageHeader';
import CustomersByMonthReportInteractive from './components/CustomersByMonthReportInteractive';

export const metadata: Metadata = {
  title: 'Clientes Nuevos y Recurrentes - Citalia',
  description: 'Detalle por mes de los clientes nuevos y recurrentes que visitaron el salón.',
};

export default function CustomersByMonthReportPage() {
  return (
    <div className="min-h-screen bg-background">
      <NavigationSidebar />

      <main className="md:ml-[280px] min-h-screen">
        <PageHeader
          title="Clientes Nuevos y Recurrentes"
          breadcrumbItems={[
            { label: 'Inicio', href: '/main-dashboard' },
            { label: 'Clientes Nuevos y Recurrentes', href: '/customers-by-month-report' },
          ]}
        />

        <div className="p-6">
          <CustomersByMonthReportInteractive />
        </div>
      </main>
    </div>
  );
}
