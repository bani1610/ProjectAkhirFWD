<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <title>Kuitansi {{ $invoice?->number }}</title>
    @php
        $rp = fn (int $n) => 'Rp '.number_format($n, 0, ',', '.');
        $receiptNo = 'KW-'.str_pad((string) $payment->id, 6, '0', STR_PAD_LEFT);
        $method = [
            'cash' => 'Tunai',
            'gateway' => 'Pembayaran online (Midtrans)',
            'rent_credit' => 'Kredit DP reservasi',
        ][$payment->method] ?? 'Transfer bank';
        // Number::spell butuh ekstensi intl; tanpa itu baris terbilang dilewati.
        $terbilang = extension_loaded('intl')
            ? ucfirst(\Illuminate\Support\Number::spell((int) $payment->amount, 'id')).' rupiah'
            : null;
        $dpCredit = $invoice ? (int) $invoice->payments->where('status', 'approved')->where('method', 'rent_credit')->sum('amount') : 0;
        $roomLabel = $room ? 'Kamar '.$room->number.($room->floor ? ', lantai '.$room->floor : '') : 'Kamar -';
        $period = $invoice
            ? $invoice->period_start?->translatedFormat('j F Y').' s.d. '.$invoice->period_end?->translatedFormat('j F Y')
            : '-';
        $verifiedBy = $payment->method === 'gateway'
            ? 'Terverifikasi otomatis oleh Midtrans'
            : ($payment->verifier?->name ? 'Diverifikasi oleh '.$payment->verifier->name : null);
    @endphp
    <style>
        @page { margin: 22px 26px; }
        body { font-family: DejaVu Sans, sans-serif; font-size: 9.5px; color: #111; line-height: 1.45; }
        table { width: 100%; border-collapse: collapse; }
        td { vertical-align: top; }

        .head td { padding-bottom: 10px; }
        .kost { font-size: 13px; font-weight: bold; letter-spacing: .2px; }
        .sub { color: #555; font-size: 8.5px; }
        .doc { text-align: right; }
        .doc-title { font-size: 16px; font-weight: bold; letter-spacing: 3px; }
        .doc-meta { font-size: 8.5px; color: #555; }
        .rule { border-top: 1.5px solid #111; border-bottom: .5px solid #111; height: 2px; margin-bottom: 14px; }

        .fields td { padding: 5px 0; }
        .fields .k { width: 30%; color: #444; }
        .fields .c { width: 3%; color: #444; }
        .fields .v { border-bottom: .5px dotted #999; }
        .words { font-style: italic; background: #f3f3f3; padding: 4px 6px; }

        .lines { margin-top: 12px; }
        .lines th { text-align: left; font-size: 8px; text-transform: uppercase; letter-spacing: .6px; color: #555;
                    border-bottom: .5px solid #111; padding: 3px 0; font-weight: normal; }
        .lines td { padding: 4px 0; border-bottom: .5px solid #ddd; }
        .lines .num { text-align: right; white-space: nowrap; }
        .lines .sum td { border-bottom: none; border-top: .5px solid #111; font-weight: bold; }

        .foot { margin-top: 18px; }
        .amount { border: 1.5px solid #111; padding: 7px 10px; font-size: 14px; font-weight: bold; display: inline-block; }
        .amount small { display: block; font-size: 7.5px; font-weight: normal; letter-spacing: .6px; text-transform: uppercase; color: #555; }
        .stamp { display: inline-block; margin-top: 8px; border: 1px solid #111; padding: 1px 8px;
                 font-size: 8px; font-weight: bold; letter-spacing: 2px; }
        .sign { text-align: center; width: 45%; }
        .sign .space { height: 34px; }
        .sign .name { border-top: .5px solid #111; padding-top: 3px; font-weight: bold; }

        .note { margin-top: 16px; padding-top: 6px; border-top: .5px solid #ccc; color: #666; font-size: 7.5px; }
    </style>
</head>
<body>
    <table class="head">
        <tr>
            <td>
                <div class="kost">{{ $kostName }}</div>
                @if ($kostAddress)
                    <div class="sub">{{ $kostAddress }}</div>
                @endif
                @if ($kostWhatsapp ?? null)
                    <div class="sub">WhatsApp {{ $kostWhatsapp }}</div>
                @endif
            </td>
            <td class="doc">
                <div class="doc-title">KUITANSI</div>
                <div class="doc-meta">No. {{ $receiptNo }}</div>
                <div class="doc-meta">Tagihan {{ $invoice?->number ?? '-' }}</div>
            </td>
        </tr>
    </table>
    <div class="rule"></div>

    <table class="fields">
        <tr>
            <td class="k">Telah terima dari</td><td class="c">:</td>
            <td class="v"><strong>{{ $tenant?->name ?? '-' }}</strong></td>
        </tr>
        @if ($terbilang)
            <tr>
                <td class="k">Uang sejumlah</td><td class="c">:</td>
                <td><div class="words">{{ $terbilang }}</div></td>
            </tr>
        @endif
        <tr>
            <td class="k">Untuk pembayaran</td><td class="c">:</td>
            <td class="v">
                Sewa {{ $roomLabel }} periode {{ $period }}
                @if ($invoice?->period_months)
                    ({{ $invoice->period_months }} bulan)
                @endif
            </td>
        </tr>
        <tr>
            <td class="k">Cara pembayaran</td><td class="c">:</td>
            <td class="v">
                {{ $method }}
                @if ($payment->gateway_reference)
                    &middot; ref. {{ $payment->gateway_reference }}
                @endif
            </td>
        </tr>
    </table>

    @if ($dpCredit > 0 && $payment->method !== 'rent_credit')
        <table class="lines">
            <tr><th>Rincian</th><th class="num">Jumlah</th></tr>
            <tr><td>Tagihan sewa {{ $invoice->number }}</td><td class="num">{{ $rp((int) $invoice->amount) }}</td></tr>
            <tr><td>Dikurangi DP reservasi</td><td class="num">&minus; {{ $rp($dpCredit) }}</td></tr>
            <tr class="sum"><td>Dibayar pada kuitansi ini</td><td class="num">{{ $rp((int) $payment->amount) }}</td></tr>
        </table>
    @endif

    <table class="foot">
        <tr>
            <td>
                <div class="amount"><small>Jumlah diterima</small>{{ $rp((int) $payment->amount) }}</div><br>
                <div class="stamp">LUNAS</div>
            </td>
            <td class="sign">
                <div>{{ $payment->paid_at?->translatedFormat('j F Y') }}</div>
                <div class="sub">Penerima,</div>
                <div class="space"></div>
                <div class="name">Pengelola {{ $kostName }}</div>
                @if ($verifiedBy)
                    <div class="sub">{{ $verifiedBy }}</div>
                @endif
            </td>
        </tr>
    </table>

    <div class="note">
        Dokumen elektronik, sah tanpa tanda tangan basah. Dicetak {{ $issuedAt->translatedFormat('j F Y, H:i') }} WIB.
    </div>
</body>
</html>
