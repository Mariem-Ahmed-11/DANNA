<?php

use App\Models\Hospital;
use App\Models\Product;
use App\Models\ProductCategory;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

function createStoreSuperAdmin(string $email = 'store-admin@example.test'): User
{
    $admin = User::query()->create([
        'name' => 'Store Super Admin',
        'email' => $email,
        'password' => 'correct-horse-battery-staple',
    ]);
    $admin->forceFill(['role' => 'super_admin', 'status' => 'active'])->save();

    return $admin;
}

function validProductCategoryPayload(array $overrides = []): array
{
    return array_merge([
        'name' => 'Newborn Care',
        'description' => 'Essential products for newborn care.',
    ], $overrides);
}

function validProductPayload(int $categoryId, array $overrides = []): array
{
    return array_merge([
        'name' => 'Hypoallergenic Baby Wipes',
        'description' => 'Fragrance-free wipes for sensitive newborn skin.',
        'price' => 89.5,
        'product_category_id' => $categoryId,
        'stock_quantity' => 42,
        'is_available' => true,
        'is_visible' => true,
    ], $overrides);
}

function validProductUpload(string $name): UploadedFile
{
    $png = base64_decode(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=',
        true
    );

    return UploadedFile::fake()->createWithContent($name, $png);
}

test('store management endpoints require an active super admin', function () {
    $this->getJson('/api/admin/products')->assertUnauthorized();
    $this->getJson('/api/admin/product-categories')->assertUnauthorized();
    $this->postJson('/api/admin/product-categories', validProductCategoryPayload())
        ->assertUnauthorized();

    $hospital = Hospital::query()->create([
        'name' => 'Store Access Hospital',
        'city' => 'Cairo',
    ]);
    $hospital->forceFill(['status' => 'approved'])->save();
    $hospitalAdmin = $hospital->users()->create([
        'name' => 'Store Hospital Admin',
        'email' => 'store-hospital-admin@example.test',
        'password' => 'correct-horse-battery-staple',
    ]);
    $hospitalAdmin->forceFill(['role' => 'hospital_admin', 'status' => 'active'])->save();

    $this->actingAs($hospitalAdmin)
        ->getJson('/api/admin/products')
        ->assertForbidden();

    $inactiveAdmin = createStoreSuperAdmin('inactive-store-admin@example.test');
    $inactiveAdmin->forceFill(['status' => 'suspended'])->save();

    $this->actingAs($inactiveAdmin)
        ->getJson('/api/admin/product-categories')
        ->assertForbidden();
});

test('super admin can manage product categories safely', function () {
    $admin = createStoreSuperAdmin();

    $created = $this->actingAs($admin)
        ->postJson('/api/admin/product-categories', validProductCategoryPayload())
        ->assertCreated()
        ->assertJsonPath('data.name', 'Newborn Care')
        ->assertJsonPath('data.products_count', 0);

    $categoryId = $created->json('data.id');

    $this->actingAs($admin)
        ->getJson('/api/admin/product-categories')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $categoryId);

    $this->actingAs($admin)
        ->patchJson("/api/admin/product-categories/{$categoryId}", [
            'name' => 'Newborn Essentials',
            'description' => 'Updated category description.',
        ])
        ->assertOk()
        ->assertJsonPath('data.name', 'Newborn Essentials');

    $this->actingAs($admin)
        ->postJson('/api/admin/product-categories', validProductCategoryPayload([
            'name' => 'Newborn Essentials',
        ]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['name']);

    $product = Product::query()->create([
        'name' => 'Category Protected Product',
        'price' => 25,
        'product_category_id' => $categoryId,
        'stock_quantity' => 5,
    ]);

    $this->actingAs($admin)
        ->deleteJson("/api/admin/product-categories/{$categoryId}")
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['category']);

    $this->assertDatabaseHas('product_categories', ['id' => $categoryId]);

    $product->delete();

    $this->actingAs($admin)
        ->deleteJson("/api/admin/product-categories/{$categoryId}")
        ->assertOk();

    $this->assertDatabaseMissing('product_categories', ['id' => $categoryId]);
});

test('super admin can create list update hide delete products and manage inventory', function () {
    $admin = createStoreSuperAdmin('store-crud-admin@example.test');
    $category = ProductCategory::query()->create([
        'name' => 'Feeding',
        'description' => 'Bottles and feeding accessories.',
    ]);

    $created = $this->actingAs($admin)
        ->postJson('/api/admin/products', validProductPayload($category->id))
        ->assertCreated()
        ->assertJsonPath('data.name', 'Hypoallergenic Baby Wipes')
        ->assertJsonPath('data.category.name', 'Feeding')
        ->assertJsonPath('data.price', '89.50')
        ->assertJsonPath('data.stock_quantity', 42)
        ->assertJsonPath('data.is_available', true)
        ->assertJsonPath('data.is_visible', true);

    $productId = $created->json('data.id');

    $this->actingAs($admin)
        ->getJson('/api/admin/products')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $productId);

    $this->actingAs($admin)
        ->patchJson("/api/admin/products/{$productId}", [
            'price' => 99.99,
            'stock_quantity' => 10,
            'is_available' => false,
        ])
        ->assertOk()
        ->assertJsonPath('data.price', '99.99')
        ->assertJsonPath('data.stock_quantity', 10)
        ->assertJsonPath('data.is_available', false);

    $this->actingAs($admin)
        ->patchJson("/api/admin/products/{$productId}/status", ['is_visible' => false])
        ->assertOk()
        ->assertJsonPath('data.is_visible', false);

    $this->actingAs($admin)
        ->patchJson("/api/admin/products/{$productId}/status", ['is_available' => true])
        ->assertOk()
        ->assertJsonPath('data.is_available', true);

    $this->actingAs($admin)
        ->patchJson("/api/admin/products/{$productId}/status", [])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['is_available']);

    $this->actingAs($admin)
        ->deleteJson("/api/admin/products/{$productId}")
        ->assertOk();

    $this->assertDatabaseMissing('products', ['id' => $productId]);
});

test('product images can be uploaded replaced and removed', function () {
    Storage::fake('public');
    $admin = createStoreSuperAdmin('store-image-admin@example.test');
    $category = ProductCategory::query()->create(['name' => 'Bath Care']);

    $created = $this->actingAs($admin)
        ->post('/api/admin/products', [
            ...validProductPayload($category->id),
            'image' => validProductUpload('product.png'),
        ], ['Accept' => 'application/json'])
        ->assertCreated()
        ->assertJsonMissingPath('data.image_path');

    $product = Product::query()->findOrFail($created->json('data.id'));
    expect($product->image_path)->not->toBeNull();
    Storage::disk('public')->assertExists($product->image_path);
    expect($created->json('data.image_url'))->toContain('/storage/product-images/');

    $firstPath = $product->image_path;

    $this->actingAs($admin)
        ->post("/api/admin/products/{$product->id}", [
            '_method' => 'PATCH',
            'image' => validProductUpload('product-replacement.png'),
        ], ['Accept' => 'application/json'])
        ->assertOk();

    $replacementPath = $product->fresh()->image_path;
    expect($replacementPath)->not->toBe($firstPath);
    Storage::disk('public')->assertExists($replacementPath);
    Storage::disk('public')->assertMissing($firstPath);

    $this->actingAs($admin)
        ->post("/api/admin/products/{$product->id}", [
            '_method' => 'PATCH',
            'remove_image' => '1',
        ], ['Accept' => 'application/json'])
        ->assertOk()
        ->assertJsonPath('data.image_url', null);

    expect($product->fresh()->image_path)->toBeNull();
    Storage::disk('public')->assertMissing($replacementPath);
});

test('product management validates prices stock categories and images', function () {
    Storage::fake('public');
    $admin = createStoreSuperAdmin('store-validation-admin@example.test');
    $category = ProductCategory::query()->create(['name' => 'Validated Category']);

    foreach ([
        ['name' => ''],
        ['price' => -1],
        ['price' => 'not-a-price'],
        ['stock_quantity' => -5],
        ['product_category_id' => 99999],
    ] as $payload) {
        $this->actingAs($admin)
            ->postJson('/api/admin/products', validProductPayload($category->id, $payload))
            ->assertUnprocessable();
    }

    $this->actingAs($admin)
        ->post('/api/admin/products', [
            ...validProductPayload($category->id),
            'image' => UploadedFile::fake()->create('product.svg', 10, 'image/svg+xml'),
        ], ['Accept' => 'application/json'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['image']);

    Storage::disk('public')->assertDirectoryEmpty('product-images');
});
