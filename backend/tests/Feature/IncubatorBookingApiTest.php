<?php

use App\Models\Hospital;
use App\Models\IncubatorBooking;
use App\Models\IncubatorUnit;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

function makeBookingTestHospital(string $name, string $role = 'hospital_admin', string $status = 'approved'): array
{
    $hospital = Hospital::query()->create([
        'name' => $name,
        'city' => 'Springfield',
    ]);
    $hospital->forceFill(['status' => $status])->save();

    $user = $hospital->users()->create([
        'name' => "{$name} User",
        'email' => strtolower(str_replace(' ', '-', $name)).'@example.test',
        'password' => 'correct-horse-battery-staple',
    ]);
    $user->forceFill([
        'role' => $role,
        'status' => 'active',
    ])->save();

    return [$hospital, $user];
}

function makeBookingTestUnit(Hospital $hospital, int $availableCapacity = 3): IncubatorUnit
{
    return $hospital->incubatorUnits()->create([
        'name' => 'Neonatal intensive care',
        'total_capacity' => 8,
        'available_capacity' => $availableCapacity,
        'price' => '850.00',
    ]);
}

function createBookingForUnit(Hospital $hospital, IncubatorUnit $unit, string $customerName): IncubatorBooking
{
    return $hospital->incubatorBookings()->create([
        'incubator_unit_id' => $unit->id,
        'incubator_unit_name' => $unit->name,
        'unit_price' => $unit->price,
        'customer_name' => $customerName,
        'customer_phone' => '01012345678',
        'customer_email' => null,
        'preferred_date' => null,
        'notes' => null,
    ]);
}

test('a customer can submit a booking request for an available unit at an approved hospital', function () {
    [$hospital] = makeBookingTestHospital('Approved Hospital');
    $unit = makeBookingTestUnit($hospital, 2);

    $response = $this->postJson('/api/public/incubator-bookings', [
        'incubator_unit_id' => $unit->id,
        'customer_name' => 'Mona Hassan',
        'customer_phone' => '01012345678',
        'customer_email' => 'mona@example.test',
        'preferred_date' => now()->addDays(2)->toDateString(),
        'notes' => 'Please call before confirming.',
    ])
        ->assertCreated()
        ->assertJsonPath('data.hospital_id', $hospital->id)
        ->assertJsonPath('data.incubator_unit_id', $unit->id)
        ->assertJsonPath('data.incubator_unit_name', 'Neonatal intensive care')
        ->assertJsonPath('data.unit_price', '850.00')
        ->assertJsonPath('data.customer_name', 'Mona Hassan')
        ->assertJsonPath('data.status', 'pending');

    expect($response->json('data.preferred_date'))->toBe(now()->addDays(2)->toDateString());
    $this->assertDatabaseHas('incubator_bookings', [
        'hospital_id' => $hospital->id,
        'incubator_unit_id' => $unit->id,
        'customer_email' => 'mona@example.test',
        'notes' => 'Please call before confirming.',
        'status' => 'pending',
    ]);
    expect($unit->fresh()->available_capacity)->toBe(2);
});

test('booking requests cannot be created for unavailable units or unapproved hospitals', function () {
    [$approvedHospital] = makeBookingTestHospital('Full Hospital');
    $fullUnit = makeBookingTestUnit($approvedHospital, 0);

    [$pendingHospital] = makeBookingTestHospital('Pending Hospital', status: 'pending_review');
    $pendingUnit = makeBookingTestUnit($pendingHospital);

    foreach ([$fullUnit, $pendingUnit] as $unit) {
        $this->postJson('/api/public/incubator-bookings', [
            'incubator_unit_id' => $unit->id,
            'customer_name' => 'Customer',
            'customer_phone' => '01012345678',
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['incubator_unit_id']);
    }

    $this->assertDatabaseCount('incubator_bookings', 0);
});

test('customers cannot set booking ownership or status and required details are validated', function () {
    [$hospital] = makeBookingTestHospital('Validation Hospital');
    $unit = makeBookingTestUnit($hospital);
    [$otherHospital] = makeBookingTestHospital('Other Hospital');

    $this->postJson('/api/public/incubator-bookings', [
        'incubator_unit_id' => $unit->id,
        'customer_name' => 'Customer',
        'customer_phone' => '01012345678',
        'hospital_id' => $otherHospital->id,
        'status' => 'confirmed',
    ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['hospital_id', 'status']);

    $this->postJson('/api/public/incubator-bookings', [
        'incubator_unit_id' => $unit->id,
        'customer_name' => '',
        'customer_phone' => '',
        'customer_email' => 'not-an-email',
    ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['customer_name', 'customer_phone', 'customer_email']);

    $this->assertDatabaseCount('incubator_bookings', 0);
});

test('hospital booking lists are authenticated and scoped to the signed-in hospital', function () {
    [$hospitalA, $hospitalAUser] = makeBookingTestHospital('Hospital A');
    [$hospitalB] = makeBookingTestHospital('Hospital B');
    $unitA = makeBookingTestUnit($hospitalA);
    $unitB = makeBookingTestUnit($hospitalB);
    createBookingForUnit($hospitalA, $unitA, 'Customer A');
    createBookingForUnit($hospitalB, $unitB, 'Customer B');

    $this->getJson('/api/hospital/incubator-bookings')->assertUnauthorized();

    $superAdmin = User::factory()->create();
    $this->actingAs($superAdmin)
        ->getJson('/api/hospital/incubator-bookings')
        ->assertForbidden();

    $staff = $hospitalA->users()->create([
        'name' => 'Hospital A Staff',
        'email' => 'hospital-a-staff@example.test',
        'password' => 'correct-horse-battery-staple',
    ]);
    $staff->forceFill([
        'role' => 'hospital_staff',
        'status' => 'active',
    ])->save();

    foreach ([$hospitalAUser, $staff] as $user) {
        $this->actingAs($user)
            ->getJson('/api/hospital/incubator-bookings')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.customer_name', 'Customer A')
            ->assertJsonPath('data.0.incubator_unit_name', 'Neonatal intensive care')
            ->assertJsonPath('data.0.unit_price', '850.00');
    }
});
