import { Link } from 'react-router';
import { Notice, PageTitle } from '@/components/ui';

/** Beranda sie kebersihan. Pembagian piketnya menyusul (docs/product/prd-cleaning.md §6). */
export function CleaningHomePage() {
  return (
    <div className="max-w-2xl">
      <PageTitle>Piket kebersihan</PageTitle>
      <Notice tone="warn">Pembagian piket kebersihan belum tersedia di aplikasi ini.</Notice>
      <p className="mt-5">
        Yang sudah bisa: catat santri yang izin, cuti, atau sakit di menu{' '}
        <Link to="/santri" className="font-semibold underline underline-offset-4">
          Santri
        </Link>
        . Catatan itu dipakai bersama sie ketertiban dan keamanan.
      </p>
    </div>
  );
}
