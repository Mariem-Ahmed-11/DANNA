<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\IncubatorBooking;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class HospitalIncubatorBookingController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return response()->json([
            'data' => IncubatorBooking::query()
                ->where('hospital_id', $request->user()->hospital_id)
                ->latest('created_at')
                ->get([
                    'id',
                    'incubator_unit_id',
                    'incubator_unit_name',
                    'unit_price',
                    'customer_name',
                    'customer_phone',
                    'customer_email',
                    'preferred_date',
                    'notes',
                    'status',
                    'created_at',
                ]),
        ]);
    }
}
