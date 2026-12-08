<?php

use App\Models\DepositTransaction;
use App\Models\Occupancy;
use App\Services\RentCreditService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('occupancies', function (Blueprint $table) {
            $table->unsignedInteger('rent_credit_balance')->default(0)->after('deposit_amount');
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->enum('method', ['transfer', 'cash', 'gateway', 'rent_credit'])->change();
        });

        Occupancy::query()
            ->where('status', Occupancy::STATUS_ACTIVE)
            ->with('depositTransactions')
            ->chunkById(100, function ($occupancies): void {
                $credits = app(RentCreditService::class);

                foreach ($occupancies as $occupancy) {
                    $transactions = $occupancy->depositTransactions;
                    if ($transactions->isNotEmpty()) {
                        $balance = $transactions->sum(
                            fn (DepositTransaction $transaction) => $transaction->type === 'received'
                                ? (int) $transaction->amount
                                : -(int) $transaction->amount
                        );
                    } else {
                        $balance = $occupancy->deposit_status === 'received'
                            ? (int) $occupancy->deposit_amount
                            : 0;
                    }

                    $occupancy->update(['rent_credit_balance' => max(0, $balance)]);
                    if ($balance > 0) {
                        $credits->applyAvailable($occupancy);
                    }
                }
            });
    }

    public function down(): void
    {
        Schema::table('occupancies', function (Blueprint $table) {
            $table->dropColumn('rent_credit_balance');
        });

        if (! DB::table('payments')->where('method', 'rent_credit')->exists()) {
            Schema::table('payments', function (Blueprint $table) {
                $table->enum('method', ['transfer', 'cash', 'gateway'])->change();
            });
        }
    }
};
