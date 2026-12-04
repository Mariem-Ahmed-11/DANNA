<?php

use App\Models\Doctor;
use App\Models\Hospital;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

function createDoctorSuperAdmin(string $email = 'doctor-admin@example.test'): User
{
    $admin = User::query()->create([
        'name' => 'Doctor Super Admin',
        'email' => $email,
        'password' => 'correct-horse-battery-staple',
    ]);
    $admin->forceFill(['role' => 'super_admin', 'status' => 'active'])->save();

    return $admin;
}

function createDoctorHospital(string $name = 'Doctor Hospital'): Hospital
{
    $hospital = Hospital::query()->create([
        'name' => $name,
        'city' => 'Cairo',
    ]);
    $hospital->forceFill(['status' => 'approved'])->save();

    return $hospital;
}

function validDoctorUpload(string $name): UploadedFile
{
    $png = base64_decode(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=',
        true
    );

    return UploadedFile::fake()->createWithContent($name, $png);
}

function validDoctorPayload(array $overrides = []): array
{
    return array_merge([
        'name' => 'Dr. Mona Hassan',
        'specialty' => 'Neonatology',
        'qualifications' => 'MD, Pediatrics; Fellowship in Neonatology',
        'biography' => 'Specialist in the care of premature and critically ill newborns.',
        'phone' => '+20 100 000 0000',
        'email' => 'mona.hassan@example.test',
        'is_active' => true,
    ], $overrides);
}

test('doctor management endpoints require an active super admin', function () {
    $this->getJson('/api/admin/doctors')->assertUnauthorized();
    $this->postJson('/api/admin/doctors', validDoctorPayload())->assertUnauthorized();

    $hospital = createDoctorHospital('Doctor Access Hospital');
    $hospitalAdmin = $hospital->users()->create([
        'name' => 'Doctor Hospital Admin',
        'email' => 'doctor-hospital-admin@example.test',
        'password' => 'correct-horse-battery-staple',
    ]);
    $hospitalAdmin->forceFill(['role' => 'hospital_admin', 'status' => 'active'])->save();

    $this->actingAs($hospitalAdmin)
        ->getJson('/api/admin/doctors')
        ->assertForbidden();

    $inactiveAdmin = createDoctorSuperAdmin('inactive-doctor-admin@example.test');
    $inactiveAdmin->forceFill(['status' => 'suspended'])->save();

    $this->actingAs($inactiveAdmin)
        ->getJson('/api/admin/doctors')
        ->assertForbidden();
});

test('active super admin can create list update activate deactivate and delete doctors', function () {
    $admin = createDoctorSuperAdmin();
    $hospital = createDoctorHospital('Associated Doctor Hospital');

    $created = $this->actingAs($admin)
        ->postJson('/api/admin/doctors', [
            ...validDoctorPayload(),
            'hospital_id' => $hospital->id,
        ])
        ->assertCreated()
        ->assertJsonPath('data.name', 'Dr. Mona Hassan')
        ->assertJsonPath('data.specialty', 'Neonatology')
        ->assertJsonPath('data.hospital.name', 'Associated Doctor Hospital')
        ->assertJsonPath('data.is_active', true)
        ->assertJsonMissingPath('data.image_path');

    $doctorId = $created->json('data.id');

    $this->actingAs($admin)
        ->getJson('/api/admin/doctors')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $doctorId)
        ->assertJsonPath('data.0.hospital.id', $hospital->id);

    $this->actingAs($admin)
        ->patchJson("/api/admin/doctors/{$doctorId}", [
            'name' => 'Dr. Mona Hassan Ali',
            'specialty' => 'Neonatal Intensive Care',
            'hospital_id' => null,
        ])
        ->assertOk()
        ->assertJsonPath('data.name', 'Dr. Mona Hassan Ali')
        ->assertJsonPath('data.specialty', 'Neonatal Intensive Care')
        ->assertJsonPath('data.hospital', null);

    $this->actingAs($admin)
        ->patchJson("/api/admin/doctors/{$doctorId}/status", ['is_active' => false])
        ->assertOk()
        ->assertJsonPath('data.is_active', false);

    $this->actingAs($admin)
        ->patchJson("/api/admin/doctors/{$doctorId}/status", ['is_active' => true])
        ->assertOk()
        ->assertJsonPath('data.is_active', true);

    $this->actingAs($admin)
        ->deleteJson("/api/admin/doctors/{$doctorId}")
        ->assertOk();

    $this->assertDatabaseMissing('doctors', ['id' => $doctorId]);
});

test('doctor images can be uploaded replaced and removed', function () {
    Storage::fake('public');
    $admin = createDoctorSuperAdmin('doctor-image-admin@example.test');

    $created = $this->actingAs($admin)
        ->post('/api/admin/doctors', [
            ...validDoctorPayload(),
            'image' => validDoctorUpload('doctor.png'),
        ], ['Accept' => 'application/json'])
        ->assertCreated()
        ->assertJsonMissingPath('data.image_path');

    $doctor = Doctor::query()->findOrFail($created->json('data.id'));
    expect($doctor->image_path)->not->toBeNull();
    Storage::disk('public')->assertExists($doctor->image_path);
    expect($created->json('data.image_url'))->toContain('/storage/doctor-images/');

    $firstPath = $doctor->image_path;

    $this->actingAs($admin)
        ->post("/api/admin/doctors/{$doctor->id}", [
            '_method' => 'PATCH',
            'image' => validDoctorUpload('doctor-replacement.png'),
        ], ['Accept' => 'application/json'])
        ->assertOk();

    $replacementPath = $doctor->fresh()->image_path;
    expect($replacementPath)->not->toBe($firstPath);
    Storage::disk('public')->assertExists($replacementPath);
    Storage::disk('public')->assertMissing($firstPath);

    $this->actingAs($admin)
        ->post("/api/admin/doctors/{$doctor->id}", [
            '_method' => 'PATCH',
            'remove_image' => '1',
        ], ['Accept' => 'application/json'])
        ->assertOk()
        ->assertJsonPath('data.image_url', null);

    expect($doctor->fresh()->image_path)->toBeNull();
    Storage::disk('public')->assertMissing($replacementPath);
});

test('doctor management validates required fields and supported images', function () {
    Storage::fake('public');
    $admin = createDoctorSuperAdmin('doctor-validation-admin@example.test');

    foreach ([
        ['name' => ''],
        ['specialty' => ''],
        ['email' => 'not-an-email'],
        ['hospital_id' => 99999],
    ] as $payload) {
        $this->actingAs($admin)
            ->postJson('/api/admin/doctors', validDoctorPayload($payload))
            ->assertUnprocessable();
    }

    $this->actingAs($admin)
        ->post('/api/admin/doctors', [
            ...validDoctorPayload(),
            'image' => UploadedFile::fake()->create('doctor.svg', 10, 'image/svg+xml'),
        ], ['Accept' => 'application/json'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['image']);

    Storage::disk('public')->assertDirectoryEmpty('doctor-images');
});
