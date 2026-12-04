<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->text('description')->nullable();
            $table->decimal('price', 10, 2)->default(0);
            $table->foreignId('product_category_id')->constrained('product_categories')->restrictOnDelete();
            $table->unsignedInteger('stock_quantity')->default(0);
            $table->boolean('is_available')->default(true);
            $table->boolean('is_visible')->default(true);
            $table->string('image_path')->nullable();
            $table->timestamps();

            $table->index('product_category_id');
            $table->index('is_available');
            $table->index('is_visible');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('products');
    }
};
