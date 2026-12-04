<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\IncubatorUnit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class PublicIncubatorBookingController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'incubator_unit_id' => ['required', 'integer', 'exists:incubator_units,id'],
            'customer_name' => ['required', 'string', 'max:255'],
            'customer_phone' => ['required', 'string', 'max:32'],
            'customer_email' => ['nullable', 'email', 'max:255'],
            'preferred_date' => ['nullable', 'date', 'after_or_equal:today'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'hospital_id' => ['prohibited'],
            'incubator_unit_name' => ['prohibited'],
            'unit_price' => ['prohibited'],
            'status' => ['prohibited'],
        ]);

        $unit = IncubatorUnit::query()
            ->with('hospital')
            ->findOrFail($validated['incubator_unit_id']);

        if ($unit->hospital->status !== 'approved' || $unit->available_capacity < 1) {
            throw ValidationException::withMessages([
                'incubator_unit_id' => ['This incubator unit is not currently accepting booking requests.'],
            ]);
        }

        $booking = $unit->hospital->incubatorBookings()->create([
            'incubator_unit_id' => $unit->id,
            'incubator_unit_name' => $unit->name,
            'unit_price' => $unit->price,
            'customer_name' => $validated['customer_name'],
            'customer_phone' => $validated['customer_phone'],
            'customer_email' => $validated['customer_email'] ?? null,
            'preferred_date' => $validated['preferred_date'] ?? null,
            'notes' => $validated['notes'] ?? null,
            'status' => 'pending',
        ]);

        return response()->json([
            'message' => 'Booking request submitted.',
            'data' => $booking,
        ], 201);
    }
}
