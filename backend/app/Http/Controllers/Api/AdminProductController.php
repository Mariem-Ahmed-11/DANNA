<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Throwable;

class AdminProductController extends Controller
{
    public function index(): JsonResponse
    {
        $products = Product::query()
            ->with('category:id,name')
            ->latest('id')
            ->get();

        return response()->json(['data' => $products]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $this->validatedData($request);
        $imagePath = $this->storeImage($request);

        try {
            $product = Product::query()->create([
                ...$this->productData($validated),
                'image_path' => $imagePath,
            ]);
        } catch (Throwable $exception) {
            if ($imagePath !== null) {
                Storage::disk('public')->delete($imagePath);
            }

            throw $exception;
        }

        return response()->json([
            'message' => 'Product created.',
            'data' => $product->load('category:id,name'),
        ], 201);
    }

    public function update(Request $request, Product $product): JsonResponse
    {
        $validated = $this->validatedData($request, $product);
        $oldImagePath = $product->image_path;
        $newImagePath = $this->storeImage($request);
        $removeImage = $request->boolean('remove_image');

        try {
            $product->fill($this->productData($validated));

            if ($newImagePath !== null) {
                $product->image_path = $newImagePath;
            } elseif ($removeImage) {
                $product->image_path = null;
            }

            $product->save();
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
            'message' => 'Product updated.',
            'data' => $product->refresh()->load('category:id,name'),
        ]);
    }

    public function updateStatus(Request $request, Product $product): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'is_available' => ['sometimes', 'boolean'],
            'is_visible' => ['sometimes', 'boolean'],
        ]);

        $validator->after(function ($validator) use ($request): void {
            if (! $request->exists('is_available') && ! $request->exists('is_visible')) {
                $validator->errors()->add(
                    'is_available',
                    'Provide an availability or visibility status.'
                );
            }
        });

        $validated = $validator->validate();

        if (array_key_exists('is_available', $validated)) {
            $product->is_available = (bool) $validated['is_available'];
        }

        if (array_key_exists('is_visible', $validated)) {
            $product->is_visible = (bool) $validated['is_visible'];
        }

        $product->save();

        return response()->json([
            'message' => 'Product status updated.',
            'data' => $product->refresh()->load('category:id,name'),
        ]);
    }

    public function destroy(Product $product): JsonResponse
    {
        $imagePath = $product->image_path;
        $product->delete();

        if ($imagePath !== null) {
            Storage::disk('public')->delete($imagePath);
        }

        return response()->json(['message' => 'Product deleted.']);
    }

    private function validatedData(Request $request, ?Product $product = null): array
    {
        $validator = Validator::make($request->all(), [
            'name' => [$product ? 'sometimes' : 'required', 'required', 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'price' => [
                $product ? 'sometimes' : 'required',
                'required',
                'numeric',
                'min:0',
                'max:99999999.99',
            ],
            'product_category_id' => [
                $product ? 'sometimes' : 'required',
                'required',
                'integer',
                Rule::exists('product_categories', 'id'),
            ],
            'stock_quantity' => [
                $product ? 'sometimes' : 'required',
                'required',
                'integer',
                'min:0',
                'max:4294967295',
            ],
            'is_available' => ['sometimes', 'boolean'],
            'is_visible' => ['sometimes', 'boolean'],
            'image' => ['sometimes', 'nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
            'remove_image' => ['sometimes', 'boolean'],
        ]);

        return $validator->validate();
    }

    private function productData(array $validated): array
    {
        $data = array_intersect_key($validated, array_flip([
            'name',
            'description',
            'price',
            'product_category_id',
            'stock_quantity',
            'is_available',
            'is_visible',
        ]));

        foreach (['name', 'description'] as $field) {
            if (isset($data[$field]) && is_string($data[$field])) {
                $data[$field] = trim($data[$field]);
            }
        }

        if (array_key_exists('stock_quantity', $data)) {
            $data['stock_quantity'] = (int) $data['stock_quantity'];
        }

        return $data;
    }

    private function storeImage(Request $request): ?string
    {
        if (! $request->hasFile('image')) {
            return null;
        }

        $path = $request->file('image')->store('product-images', 'public');
        if (! is_string($path)) {
            throw new \RuntimeException('The product image could not be stored.');
        }

        return $path;
    }
}
