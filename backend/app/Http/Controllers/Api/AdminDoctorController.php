<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Doctor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Throwable;

class AdminDoctorController extends Controller
{
    public function index(): JsonResponse
    {
        $doctors = Doctor::query()
            ->with('hospital:id,name')
            ->latest('id')
            ->get();

        return response()->json(['data' => $doctors]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $this->validatedData($request);
        $imagePath = $this->storeImage($request);

        try {
            $doctor = Doctor::query()->create([
                ...$this->doctorData($validated),
                'image_path' => $imagePath,
            ]);
        } catch (Throwable $exception) {
            if ($imagePath !== null) {
                Storage::disk('public')->delete($imagePath);
            }

            throw $exception;
        }

        return response()->json([
            'message' => 'Doctor created.',
            'data' => $doctor->load('hospital:id,name'),
        ], 201);
    }

    public function update(Request $request, Doctor $doctor): JsonResponse
    {
        $validated = $this->validatedData($request, $doctor);
        $oldImagePath = $doctor->image_path;
        $newImagePath = $this->storeImage($request);
        $removeImage = $request->boolean('remove_image');

        try {
            $doctor->fill($this->doctorData($validated));

            if ($newImagePath !== null) {
                $doctor->image_path = $newImagePath;
            } elseif ($removeImage) {
                $doctor->image_path = null;
            }

            $doctor->save();
        } catch (Throwable $exception) {
            if ($newImagePath !== null) {
                Storage::disk('public')->delete($newImagePath);
            }

            throw $exception;
        }

        if ($oldImagePath !== null && ($newImagePath !== null || $removeImage)) {
            Storage::disk('public')->delete($oldImagePath);
        }

        return response()->json([
            'message' => 'Doctor updated.',
            'data' => $doctor->refresh()->load('hospital:id,name'),
        ]);
    }

    public function updateStatus(Request $request, Doctor $doctor): JsonResponse
    {
        $validated = $request->validate([
            'is_active' => ['required', 'boolean'],
        ]);

        $doctor->is_active = (bool) $validated['is_active'];
        $doctor->save();

        return response()->json([
            'message' => $doctor->is_active
                ? 'Doctor activated.'
                : 'Doctor deactivated.',
            'data' => $doctor->refresh()->load('hospital:id,name'),
        ]);
    }

    public function destroy(Doctor $doctor): JsonResponse
    {
        $imagePath = $doctor->image_path;
        $doctor->delete();

        if ($imagePath !== null) {
            Storage::disk('public')->delete($imagePath);
        }

        return response()->json(['message' => 'Doctor deleted.']);
    }

    private function validatedData(Request $request, ?Doctor $doctor = null): array
    {
        $validator = Validator::make($request->all(), [
            'name' => [$doctor ? 'sometimes' : 'required', 'required', 'string', 'max:255'],
            'specialty' => [$doctor ? 'sometimes' : 'required', 'required', 'string', 'max:120'],
            'qualifications' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'biography' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'hospital_id' => [
                'sometimes',
                'nullable',
                'integer',
                Rule::exists('hospitals', 'id'),
            ],
            'phone' => ['sometimes', 'nullable', 'string', 'max:32'],
            'email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'image' => ['sometimes', 'nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
            'remove_image' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        return $validator->validate();
    }

    private function doctorData(array $validated): array
    {
        $data = array_intersect_key($validated, array_flip([
            'name',
            'specialty',
            'qualifications',
            'biography',
            'hospital_id',
            'phone',
            'email',
            'is_active',
        ]));

        foreach (['name', 'specialty', 'qualifications', 'biography', 'phone', 'email'] as $field) {
            if (isset($data[$field]) && is_string($data[$field])) {
                $data[$field] = trim($data[$field]);
            }
        }

        return $data;
    }

    private function storeImage(Request $request): ?string
    {
        if (! $request->hasFile('image')) {
            return null;
        }

        $path = $request->file('image')->store('doctor-images', 'public');
        if (! is_string($path)) {
            throw new \RuntimeException('The doctor profile image could not be stored.');
        }

        return $path;
    }
}
