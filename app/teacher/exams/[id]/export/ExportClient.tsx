'use client';

import { useState } from 'react';
import { FileSpreadsheet, FileText, Loader2 } from 'lucide-react';

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.byteLength; i += CHUNK_SIZE) {
    chunks.push(String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CHUNK_SIZE))));
  }
  return btoa(chunks.join(''));
}

export function ExportClient({ exam, questionStats }: { exam: any, questionStats: any[] }) {
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  
  const handleExportExcel = async () => {
    const XLSX = await import('xlsx');

    // 1. Student scores sheet
    const scoreData = exam.submissions.map((sub: any, index: number) => {
      const penalty = sub.isLate ? (sub.latePenalty ?? 5) : 0;
      const raw = sub.isLate && sub.rawScore != null ? sub.rawScore : sub.totalScore;
      const finalScore = sub.isLate ? Math.max(0, raw - penalty) : sub.totalScore;

      return {
        排名: index + 1,
        年級: sub.year,
        班級: sub.class,
        座號: sub.seatNumber,
        姓名: sub.studentName,
        是否遲交: sub.isLate ? '是' : '否',
        原始分數: raw.toFixed(1),
        遲交扣分: sub.isLate ? `-${penalty}` : '-',
        最後分數: finalScore.toFixed(1),
      ...(exam.totalScore !== 100 ? {
        '百分比(%)': ((finalScore / exam.totalScore) * 100).toFixed(1) + '%'
      } : {}),
      繳交時間: new Date(sub.submittedAt).toLocaleString()
    };
  });

    // 2. Question stats sheet
    const statsData = questionStats.map((stat: any) => ({
      題號: stat.number,
      全班答對率: `${stat.correctRate}%`
    }));

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.json_to_sheet(scoreData);
    const ws2 = XLSX.utils.json_to_sheet(statsData);
    
    XLSX.utils.book_append_sheet(wb, ws1, "結構成績");
    XLSX.utils.book_append_sheet(wb, ws2, "題目答對率");
    
    XLSX.writeFile(wb, `${exam.name}_成績報表.xlsx`);
  };

  const handleExportPDF = async () => {
    try {
      setIsExportingPDF(true);
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);
      const doc = new jsPDF();
      
      // Fetch Chinese font
      const fontUrl = 'https://cdn.jsdelivr.net/npm/noto-sans-tc@1.0.1/fonts/NotoSansTC-Regular.ttf';
      const response = await fetch(fontUrl);
      const buffer = await response.arrayBuffer();
      const fontBase64 = uint8ArrayToBase64(new Uint8Array(buffer));
      
      doc.addFileToVFS('NotoSansTC-Regular.ttf', fontBase64);
      doc.addFont('NotoSansTC-Regular.ttf', 'NotoSansTC', 'normal');
      doc.setFont('NotoSansTC');
      
      doc.setFontSize(20);
      doc.text(`Exam Results: ${exam.name}`, 14, 22);
      
      doc.setFontSize(12);
      doc.text(`Total Submissions: ${exam.submissions.length}`, 14, 32);
      
      const head = exam.totalScore !== 100 
        ? ['Class', 'Seat', 'Name', 'Score', 'Percentage', 'Rank'] 
        : ['Class', 'Seat', 'Name', 'Score', 'Rank'];

      // O(1) rank lookup map (exam.submissions came pre-sorted by score)
      const rankMap = new Map<string, number>();
      exam.submissions.forEach((s: any, i: number) => {
        rankMap.set(s.id, i + 1);
      });

      // Sort by seat number
      const sortedSubmissions = [...exam.submissions].sort((a, b) => {
        const seatA = parseInt(a.seatNumber) || 0;
        const seatB = parseInt(b.seatNumber) || 0;
        return seatA - seatB;
      });

      const tableData = sortedSubmissions.map((sub: any) => {
        const rank = rankMap.get(sub.id) ?? 0;
        
        const row = [
          `${sub.year}-${sub.class}`,
          sub.seatNumber,
          sub.studentName,
          sub.totalScore.toFixed(1)
        ];
        
        if (exam.totalScore !== 100) {
          row.push(((sub.totalScore / exam.totalScore) * 100).toFixed(1) + '%');
        }
        
        row.push(rank);
        return row;
      });

      autoTable(doc, {
        startY: 40,
        head: [head],
        body: tableData,
        styles: { font: 'NotoSansTC' }
      });
      
      doc.save(`${exam.name}_Results.pdf`);
    } catch (e) {
      console.error(e);
      alert('無法載入字體或產生PDF');
    } finally {
      setIsExportingPDF(false);
    }
  };

  return (
    <div className="export-cards-grid">
      <div className="card export-card animate-fade-in" style={{ animationDelay: '0.1s' }}>
        <FileSpreadsheet size={60} className="mx-auto text-success" style={{ display: 'block', marginBottom: '1.25rem' }} />
        <h2 style={{ marginBottom: '0.85rem' }}>匯出 Excel (完整資料)</h2>
        <p className="export-card-desc">包含所有學生的詳細成績排名，以及各題目的答對率統計，適合老師後續做資料分析。</p>
        <button onClick={handleExportExcel} className="btn btn-success" style={{ padding: '0.75rem 1.75rem', fontSize: '1.05rem', minHeight: '46px' }}>
          下載 Excel 報表
        </button>
      </div>

      <div className="card export-card animate-fade-in" style={{ animationDelay: '0.2s' }}>
        <FileText size={60} className="mx-auto text-danger" style={{ display: 'block', marginBottom: '1.25rem' }} />
        <h2 style={{ marginBottom: '0.85rem' }}>匯出 PDF (快速列印)</h2>
        <p className="export-card-desc">包含全班成績排名清單，排版最佳化，適合直接列印出來張貼或歸檔備查。</p>
        <button onClick={handleExportPDF} disabled={isExportingPDF} className="btn btn-danger flex items-center justify-center gap-2 mx-auto" style={{ padding: '0.75rem 1.75rem', fontSize: '1.05rem', minHeight: '46px' }}>
          {isExportingPDF ? (
            <><Loader2 className="animate-spin" size={20} /> 產生中...</>
          ) : (
            '下載 PDF 報表'
          )}
        </button>
      </div>
    </div>
  );
}
