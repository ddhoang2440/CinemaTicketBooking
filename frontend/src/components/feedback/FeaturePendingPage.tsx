import { Link } from 'react-router-dom';
import { PageContainer } from '@/components/common/PageContainer';

export interface FeaturePendingPageProps {
  title: string;
  owner: string;
}

export function FeaturePendingPage({ title, owner }: FeaturePendingPageProps) {
  return (
    <PageContainer>
      <div className="rounded-xl border border-[#D7C4B0] bg-[#F2DFCA]/45 p-6 text-[#261305]">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#9A4600]">{owner}</p>
        <h1 className="mt-2 text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-[#5C4433]">
          Trang nghiệp vụ này đang được thành viên phụ trách ({owner}) hoàn thiện trên cùng nền tảng
          Shared Layout &amp; Design System CINEMAHUB.
        </p>
        <Link
          to="/"
          className="mt-4 inline-flex h-10 items-center rounded-lg bg-[#B85200] px-4 text-sm font-semibold text-[#FFF9F3] hover:bg-[#9A4600]"
        >
          Về trang chủ
        </Link>
      </div>
    </PageContainer>
  );
}

