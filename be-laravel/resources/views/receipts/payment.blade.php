<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <title>Kuitansi {{ $invoice?->number }}</title>
    <style>
        body { font-family: DejaVu Sans, sans-serif; font-size: 11px; color: #1f2937; }
        .header { border-bottom: 2px solid #1d4ed8; padding-bottom: 8px; margin-bottom: 14px; }
        .kost { font-size: 15px; font-weight: bold; color: #1d4ed8; }
        .muted { color: #6b7280; font-size: 10px; }
        table { width: 100%; border-collapse: collapse; }
        td { padding: 4px 0; vertical-align: top; }
        .label { width: 38%; color: #6b7280; }
        .total { font-size: 13px; font-weight: bold; }
        .footer { margin-top: 18px; border-top: 1px solid #e5e7eb; padding-top: 8px; }
    </style>
</head>
<body>
    <div class="header">
        <div class="kost">{{ $kostName }}</div>
        @if ($kostAddress)
            <div class="muted">{{ $kostAddress }}</div>
        @endif
        <div class="muted">Kuitansi Pembayaran Sewa</div>
    </div>

    <table>
        <tr>
            <td class="label">Nomor Tagihan</td>
            <td>{{ $invoice?->number ?? '-' }}</td>
        </tr>
        <tr>
            <td class="label">Nama Penyewa</td>
            <td>{{ $tenant?->name ?? '-' }}</td>
        </tr>
        <tr>
            <td class="label">Kamar</td>
            <td>{{ $room?->number ?? '-' }}</td>
        </tr>
        <tr>
            <td class="label">Periode Sewa</td>
            <td>
                {{ $invoice?->period_start?->translatedFormat('j F Y') }}
                &ndash;
                {{ $invoice?->period_end?->translatedFormat('j F Y') }}
                ({{ $invoice?->period_months }} bulan)
            </td>
        </tr>
        <tr>
            <td class="label">Metode Pembayaran</td>
            <td>{{ ['cash' => 'Tunai', 'gateway' => 'Online (Midtrans)', 'rent_credit' => 'Kredit DP reservasi'][$payment->method] ?? 'Transfer Bank' }}</td>
        </tr>
        <tr>
            <td class="label">Tanggal Pembayaran</td>
            <td>{{ $payment->paid_at?->translatedFormat('j F Y') }}</td>
        </tr>
        <tr>
            <td class="label">Status</td>
            <td>LUNAS</td>
        </tr>
        @php
            $dpCredit = $invoice ? (int) $invoice->payments->where('status', 'approved')->where('method', 'rent_credit')->sum('amount') : 0;
        @endphp
        @if ($dpCredit > 0 && $payment->method !== 'rent_credit')
            <tr>
                <td class="label">Tagihan</td>
                <td>Rp {{ number_format((int) $invoice->amount, 0, ',', '.') }}</td>
            </tr>
            <tr>
                <td class="label">Dikurangi DP reservasi</td>
                <td>Rp {{ number_format($dpCredit, 0, ',', '.') }}</td>
            </tr>
        @endif
        <tr>
            <td class="label total">Jumlah Dibayar</td>
            <td class="total">Rp {{ number_format((int) $payment->amount, 0, ',', '.') }}</td>
        </tr>
    </table>

    <div class="footer">
        <div class="muted">Diterbitkan pada {{ $issuedAt->translatedFormat('j F Y H:i') }} WIB.</div>
        <div class="muted">Kuitansi ini sah tanpa tanda tangan basah.</div>
    </div>
</body>
</html>
