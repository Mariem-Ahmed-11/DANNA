<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Hospital;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;

class PublicHospitalController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'lat' => ['nullable', 'numeric', 'between:-90,90', 'required_with:lng'],
            'lng' => ['nullable', 'numeric', 'between:-180,180', 'required_with:lat'],
            'radius_km' => ['nullable', 'numeric', 'min:1', 'max:500'],
            'only_available' => ['nullable', 'boolean'],
        ]);

        $hasOrigin = isset($validated['lat'], $validated['lng']);
        $radiusKm = isset($validated['radius_km']) ? (float) $validated['radius_km'] : null;
        $onlyAvailable = $request->boolean('only_available');

        $hospitals = Hospital::query()
            ->where('status', 'approved')
            ->with(['incubatorUnits' => fn ($query) => $query->orderBy('id')])
            ->get()
            ->map(function (Hospital $hospital) use ($hasOrigin, $validated) {
                $units = $hospital->incubatorUnits;
                $updatedAt = $units->pluck('availability_updated_at')->filter()->max();

                $distance = null;
                if ($hasOrigin && $hospital->latitude !== null && $hospital->longitude !== null) {
                    $distance = round($this->distanceKm(
                        (float) $validated['lat'],
                        (float) $validated['lng'],
                        (float) $hospital->latitude,
                        (float) $hospital->longitude
                    ), 1);
                }

                return [
                    'id' => $hospital->id,
                    'name' => $hospital->name,
                    'city' => $hospital->city,
                    'governorate' => $hospital->governorate,
                    'address' => $hospital->address,
                    'phone' => $hospital->phone,
                    'working_hours' => $hospital->working_hours,
                    'location_url' => $hospital->location_url,
                    'latitude' => $hospital->latitude,
                    'longitude' => $hospital->longitude,
                    'logo_url' => $hospital->logo_path
                        ? Storage::disk('public')->url($hospital->logo_path)
                        : null,
                    'distance_km' => $distance,
                    'available_total' => (int) $units->sum('available_capacity'),
                    'availability_updated_at' => $updatedAt
                        ? Carbon::parse($updatedAt)->toIso8601String()
                        : null,
                    'units' => $units->map(fn ($unit) => [
                        'id' => $unit->id,
                        'name' => $unit->name,
                        'total_capacity' => (int) $unit->total_capacity,
                        'available_capacity' => (int) $unit->available_capacity,
                        'price' => (float) $unit->price,
                        'availability_updated_at' => $unit->availability_updated_at
                            ? Carbon::parse($unit->availability_updated_at)->toIso8601String()
                            : null,
                    ])->values()->all(),
                ];
            })
            ->filter(function (array $hospital) use ($radiusKm, $onlyAvailable) {
                if ($onlyAvailable && $hospital['available_total'] < 1) {
                    return false;
                }

                if ($radiusKm !== null) {
                    return $hospital['distance_km'] !== null && $hospital['distance_km'] <= $radiusKm;
                }

                return true;
            })
            ->sort(fn (array $a, array $b) => [
                $a['distance_km'] === null ? 1 : 0,
                $a['distance_km'] ?? 0,
                $a['name'],
            ] <=> [
                $b['distance_km'] === null ? 1 : 0,
                $b['distance_km'] ?? 0,
                $b['name'],
            ])
            ->values();

        return response()->json(['data' => $hospitals]);
    }

    private function distanceKm(float $lat1, float $lng1, float $lat2, float $lng2): float
    {
        $earthRadiusKm = 6371.0;
        $dLat = deg2rad($lat2 - $lat1);
        $dLng = deg2rad($lng2 - $lng1);

        $a = sin($dLat / 2) ** 2
            + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLng / 2) ** 2;

        return $earthRadiusKm * 2 * atan2(sqrt($a), sqrt(1 - $a));
    }
}
