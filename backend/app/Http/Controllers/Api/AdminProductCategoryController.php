<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ProductCategory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AdminProductCategoryController extends Controller
{
    public function index(): JsonResponse
    {
        $categories = ProductCategory::query()
            ->withCount('products')
            ->orderBy('name')
            ->get();

        return response()->json(['data' => $categories]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $this->validatedData($request);
        $category = ProductCategory::query()->create($validated);

        return response()->json([
            'message' => 'Product category created.',
            'data' => $category->loadCount('products'),
        ], 201);
    }

    public function update(Request $request, ProductCategory $productCategory): JsonResponse
    {
        $validated = $this->validatedData($request, $productCategory);
        $productCategory->fill($validated)->save();

        return response()->json([
            'message' => 'Product category updated.',
            'data' => $productCategory->refresh()->loadCount('products'),
        ]);
    }

    public function destroy(ProductCategory $productCategory): JsonResponse
    {
        if ($productCategory->products()->exists()) {
            throw ValidationException::withMessages([
                'category' => [
                    'This category cannot be deleted while products are assigned to it.',
                ],
            ]);
        }

        $productCategory->delete();

        return response()->json(['message' => 'Product category deleted.']);
    }

    private function validatedData(
        Request $request,
        ?ProductCategory $productCategory = null
    ): array {
        $validator = Validator::make($request->all(), [
            'name' => [
                $productCategory ? 'sometimes' : 'required',
                'required',
                'string',
                'max:120',
                Rule::unique('product_categories', 'name')
                    ->ignore($productCategory?->id),
            ],
            'description' => ['sometimes', 'nullable', 'string', 'max:1000'],
        ]);

        $validated = $validator->validate();

        if (isset($validated['name']) && is_string($validated['name'])) {
            $validated['name'] = trim($validated['name']);
        }

        if (isset($validated['description']) && is_string($validated['description'])) {
            $validated['description'] = trim($validated['description']);
        }

        return $validated;
    }
}
