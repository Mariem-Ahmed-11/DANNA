<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class IncubatorBooking extends Model
{
    protected $fillable = [
        'incubator_unit_id',
        'incubator_unit_name',
        'unit_price',
        'customer_name',
        'customer_phone',
        'customer_email',
        'preferred_date',
        'notes',
        'status',
    ];

    protected function casts(): array
    {
        return [
            'unit_price' => 'decimal:2',
            'preferred_date' => 'date:Y-m-d',
        ];
    }

    public function hospital(): BelongsTo
    {
        return $this->belongsTo(Hospital::class);
    }

    public function incubatorUnit(): BelongsTo
    {
        return $this->belongsTo(IncubatorUnit::class);
    }
}
