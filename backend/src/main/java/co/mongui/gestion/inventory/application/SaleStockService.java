package co.mongui.gestion.inventory.application;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.inventory.domain.InventoryItem;
import co.mongui.gestion.inventory.domain.InventoryMovement;
import co.mongui.gestion.inventory.domain.MovementType;
import co.mongui.gestion.inventory.domain.RecipeLine;
import co.mongui.gestion.inventory.infrastructure.InventoryItemRepository;
import co.mongui.gestion.inventory.infrastructure.InventoryMovementRepository;
import co.mongui.gestion.inventory.infrastructure.RecipeLineRepository;
import co.mongui.gestion.menu.domain.Product;
import co.mongui.gestion.menu.domain.StockMode;
import co.mongui.gestion.menu.infrastructure.ProductRepository;
import co.mongui.gestion.shared.error.BusinessException;

/**
 * Descuento y reposición automáticos de inventario por comanda (Fase 4B, D2 y D5 de {@code docs/20}).
 *
 * <p><b>Cuándo:</b> el descuento ocurre al <i>enviar</i> la comanda (no al pagar); la reposición, al cancelar un plato
 * {@code PENDING}. Ambos corren dentro de la transacción de quien los llama ({@code MANDATORY}): si algo falla, la
 * comanda o la cancelación completas se deshacen y no queda inventario a medias.
 *
 * <p><b>Bloqueos</b> (orden de {@code docs/20} §9): la cuenta (ya bloqueada por quien llama), los productos en orden
 * ascendente de id y luego los artículos (los del producto y los de sus opciones, en un solo conjunto) en orden
 * ascendente de id. La demanda se suma por artículo antes de
 * verificar, para que dos platos que comparten ingrediente no se aprueben cada uno por separado.
 *
 * <p><b>Sin doble descuento:</b> la clave única parcial {@code (command_item_id, inventory_item_id, type)} de V12 es la
 * defensa final; antes de ella, el cierre de la cuenta no toca el inventario, los reintentos con la misma
 * {@code Idempotency-Key} no vuelven a ejecutar el envío y la fila de la cuenta serializa las comandas simultáneas.
 */
@Service
public class SaleStockService {

    public static final String INSUFFICIENT_STOCK = "INSUFFICIENT_STOCK";
    public static final String ITEM_INACTIVE = "ITEM_INACTIVE";
    /** Índice único parcial de V12 contra el doble descuento y la doble reposición. */
    static final String SALE_UNIQUE_KEY = "uq_movement_command_item_item_type";

    /** Opción elegida ligada a un artículo: descuenta {@code unitsPerSale} de ese artículo por porción vendida. */
    public record OptionStock(long inventoryItemId, BigDecimal unitsPerSale, String optionName) {
    }

    /**
     * Un plato vendido: el plato de la comanda, su producto, cuántas porciones y las opciones elegidas que traen
     * inventario propio. Si hay alguna, se descuentan ESAS en lugar del inventario del producto base; sin ellas (o si
     * ninguna opción tiene inventario) se descuenta el del producto como siempre.
     */
    public record Sale(long commandItemId, long productId, int quantity, List<OptionStock> options) {

        public Sale(long commandItemId, long productId, int quantity) {
            this(commandItemId, productId, quantity, List.of());
        }
    }

    /** Lo que un plato pide de un artículo, en unidad base. */
    private record Need(long commandItemId, long itemId, BigDecimal quantity, String productName) {
    }

    private final ProductRepository products;
    private final RecipeLineRepository recipes;
    private final InventoryItemRepository items;
    private final InventoryMovementRepository movements;

    public SaleStockService(ProductRepository products, RecipeLineRepository recipes, InventoryItemRepository items,
            InventoryMovementRepository movements) {
        this.products = products;
        this.recipes = recipes;
        this.items = items;
        this.movements = movements;
    }

    /**
     * Descuenta el inventario de los platos de una comanda. Todo o nada.
     *
     * @throws BusinessException 409 {@code ITEM_INACTIVE} si un artículo está inactivo; 409
     *     {@code INSUFFICIENT_STOCK} si algún artículo no alcanza (con el artículo y lo que falta)
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void deduct(List<Sale> sales, long userId, Instant now) {
        if (sales.isEmpty()) {
            return;
        }
        Map<Long, Product> locked = lockProducts(sales);
        List<Need> needs = needs(sales, locked);
        if (needs.isEmpty()) {
            return;
        }
        Map<Long, BigDecimal> totals = new TreeMap<>();
        for (Need need : needs) {
            totals.merge(need.itemId(), need.quantity(), BigDecimal::add);
        }
        Map<Long, InventoryItem> stock = new HashMap<>();
        for (Map.Entry<Long, BigDecimal> demand : totals.entrySet()) {
            InventoryItem item = items.lockById(demand.getKey()).orElseThrow();
            stock.put(item.getId(), item);
            String product = needs.stream().filter(n -> n.itemId() == item.getId()).findFirst().orElseThrow()
                    .productName();
            if (!item.isActive()) {
                throw new BusinessException(HttpStatus.CONFLICT,
                        "«" + product + "» no se puede enviar: el artículo «" + item.getName() + "» está inactivo.",
                        Map.of("code", ITEM_INACTIVE, "itemId", item.getId(), "itemName", item.getName()));
            }
            if (item.getQuantityOnHand().compareTo(demand.getValue()) < 0) {
                BigDecimal missing = demand.getValue().subtract(item.getQuantityOnHand());
                throw new BusinessException(HttpStatus.CONFLICT,
                        "No hay inventario suficiente de «" + item.getName() + "» para «" + product + "»: faltan "
                                + UnitConversion.format(missing) + " " + item.getUnit() + ".",
                        Map.of("code", INSUFFICIENT_STOCK, "itemId", item.getId(), "itemName", item.getName(),
                                "required", UnitConversion.normalized(demand.getValue()), "available",
                                UnitConversion.normalized(item.getQuantityOnHand()), "missing",
                                UnitConversion.normalized(missing)));
            }
        }
        List<InventoryMovement> written = new ArrayList<>();
        for (Need need : needs) {
            InventoryItem item = stock.get(need.itemId());
            BigDecimal after = item.apply(need.quantity().negate());
            written.add(InventoryMovement.forCommandItem(item, MovementType.SALE, need.quantity().negate(), after,
                    reason("Venta: ", need.productName()), need.commandItemId(), userId, now));
        }
        save(written);
    }

    /**
     * Repone lo que se descontó a un plato, a partir de sus movimientos {@code SALE} originales (nunca de la receta de
     * hoy, R11). Un plato sin descuento (producto no controlado) no hace nada; uno ya repuesto tampoco.
     *
     * @return {@code true} si escribió movimientos {@code SALE_REVERSAL}; {@code false} si no había nada que reponer
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean restore(long commandItemId, long userId, Instant now) {
        List<InventoryMovement> sold = movements.findByCommandItem(commandItemId, MovementType.SALE);
        if (sold.isEmpty() || !movements.findByCommandItem(commandItemId, MovementType.SALE_REVERSAL).isEmpty()) {
            return false;
        }
        TreeSet<Long> ids = new TreeSet<>();
        sold.forEach(m -> ids.add(m.getItem().getId()));
        Map<Long, InventoryItem> stock = new HashMap<>();
        for (Long id : ids) {
            stock.put(id, items.lockById(id).orElseThrow());
        }
        List<InventoryMovement> written = new ArrayList<>();
        for (InventoryMovement original : sold) {
            InventoryItem item = stock.get(original.getItem().getId());
            BigDecimal give = original.getQuantityChange().negate();
            BigDecimal after = item.apply(give);
            written.add(InventoryMovement.forCommandItem(item, MovementType.SALE_REVERSAL, give, after,
                    "Reposición por plato cancelado", commandItemId, userId, now));
        }
        save(written);
        return true;
    }

    /** Bloquea los productos controlados en orden ascendente de id; los no controlados no se bloquean. */
    private Map<Long, Product> lockProducts(List<Sale> sales) {
        Map<Long, Product> locked = new HashMap<>();
        for (Long id : new TreeSet<>(sales.stream().map(Sale::productId).toList())) {
            Product product = products.lockById(id).orElseThrow();
            locked.put(id, product);
        }
        return locked;
    }

    private List<Need> needs(List<Sale> sales, Map<Long, Product> locked) {
        List<Long> recipeProducts = locked.values().stream().filter(p -> p.getStockMode() == StockMode.RECIPE)
                .map(Product::getId).toList();
        Map<Long, List<RecipeLine>> lines = new HashMap<>();
        if (!recipeProducts.isEmpty()) {
            recipes.findByProducts(recipeProducts).forEach(l -> lines.computeIfAbsent(l.getProductId(), k -> new ArrayList<>()).add(l));
        }
        List<Need> needs = new ArrayList<>();
        for (Sale sale : sales) {
            Product product = locked.get(sale.productId());
            if (!sale.options().isEmpty()) {
                // Opción con inventario propio: se descuenta ese artículo en lugar del producto base. Si dos opciones
                // comparten artículo se suman (la clave única de V12 admite un movimiento por plato y artículo).
                Map<Long, BigDecimal> perItem = new TreeMap<>();
                Map<Long, String> label = new HashMap<>();
                for (OptionStock option : sale.options()) {
                    perItem.merge(option.inventoryItemId(),
                            option.unitsPerSale().multiply(BigDecimal.valueOf(sale.quantity())).setScale(3),
                            BigDecimal::add);
                    label.putIfAbsent(option.inventoryItemId(), product.getName() + " · " + option.optionName());
                }
                perItem.forEach((itemId, quantity) -> needs.add(new Need(sale.commandItemId(), itemId, quantity,
                        label.get(itemId))));
                continue;
            }
            if (product.getStockMode() == StockMode.ITEM && product.getInventoryItemId() != null) {
                needs.add(new Need(sale.commandItemId(), product.getInventoryItemId(),
                        BigDecimal.valueOf((long) sale.quantity() * product.getUnitsPerSale()).setScale(3),
                        product.getName()));
            } else if (product.getStockMode() == StockMode.RECIPE) {
                for (RecipeLine line : lines.getOrDefault(product.getId(), List.of())) {
                    needs.add(new Need(sale.commandItemId(), line.getInventoryItemId(),
                            line.getQuantity().multiply(BigDecimal.valueOf(sale.quantity())).setScale(3),
                            product.getName()));
                }
            }
        }
        return needs;
    }

    private void save(List<InventoryMovement> written) {
        try {
            movements.saveAllAndFlush(written);
        } catch (DataIntegrityViolationException e) {
            if (!violatesSaleUniqueKey(e)) {
                // Cualquier otro error de integridad (p. ej. un valor que no cabe en la columna) no es un duplicado:
                // se propaga tal cual para que no se confunda con "ya registrado" y quede su causa real en el log.
                throw e;
            }
            // Solo ocurre si alguien se saltó los bloqueos: ganó la clave única y esta operación se deshace entera.
            throw BusinessException.conflict("El inventario de este plato ya se registró.");
        }
    }

    /** {@code true} solo si la violación es de la clave única de V12 (plato, artículo y tipo de movimiento). */
    static boolean violatesSaleUniqueKey(DataIntegrityViolationException error) {
        String cause = error.getMostSpecificCause().getMessage();
        return cause != null && cause.contains(SALE_UNIQUE_KEY);
    }

    private static String reason(String prefix, String name) {
        String text = prefix + name;
        return text.length() <= 120 ? text : text.substring(0, 120);
    }
}
