package co.mongui.gestion.purchasing.application;

import java.time.Clock;
import java.util.ArrayList;
import java.util.List;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.purchasing.domain.Supplier;
import co.mongui.gestion.purchasing.infrastructure.SupplierRepository;
import co.mongui.gestion.shared.error.BusinessException;
import jakarta.persistence.criteria.Predicate;

/**
 * Proveedores. Se registran, se editan y se activan o desactivan, pero no se borran: las compras ya hechas siguen
 * mostrando a su proveedor. Un proveedor inactivo no recibe compras nuevas.
 */
@Service
public class SupplierService {

    public static final int MAX_NAME = 120;
    public static final int MAX_TAX_ID = 30;
    public static final int MAX_CONTACT = 80;
    public static final int MAX_PHONE = 30;
    public static final int MAX_EMAIL = 120;
    public static final int MAX_ADDRESS = 150;
    public static final String NOT_FOUND = "El proveedor no existe.";
    public static final String DUPLICATE_NAME = "Ya existe un proveedor con ese nombre.";
    public static final String DUPLICATE_TAX_ID = "Ya existe un proveedor con esa identificación tributaria.";

    /** Datos editables de un proveedor. Solo el nombre es obligatorio. */
    public record Data(String name, String taxId, String contactName, String phone, String email, String address) {
    }

    private final SupplierRepository suppliers;
    private final Clock clock;

    public SupplierService(SupplierRepository suppliers, Clock clock) {
        this.suppliers = suppliers;
        this.clock = clock;
    }

    /**
     * Página de proveedores por nombre. {@code q} busca en nombre, identificación, contacto, teléfono y correo;
     * {@code active} nulo no filtra por estado.
     */
    @Transactional(readOnly = true)
    public Page<Supplier> list(String q, Boolean active, int page, int size) {
        String text = Searching.query(q);
        Specification<Supplier> spec = (root, query, cb) -> {
            List<Predicate> all = new ArrayList<>();
            if (active != null) {
                all.add(cb.equal(root.get("active"), active));
            }
            if (text != null) {
                all.add(cb.or(Searching.contains(cb, root.get("name"), text),
                        Searching.contains(cb, root.get("taxId"), text),
                        Searching.contains(cb, root.get("contactName"), text),
                        Searching.contains(cb, root.get("phone"), text),
                        Searching.contains(cb, root.get("email"), text)));
            }
            return cb.and(all.toArray(Predicate[]::new));
        };
        return suppliers.findAll(spec,
                Searching.page(page, size, Sort.by(Sort.Order.asc("name").ignoreCase(), Sort.Order.asc("id"))));
    }

    @Transactional(readOnly = true)
    public Supplier get(long id) {
        return suppliers.findById(id).orElseThrow(() -> BusinessException.notFound(NOT_FOUND));
    }

    @Transactional
    public Supplier create(Data data, long userId) {
        Data clean = clean(data);
        if (suppliers.existsByNameIgnoreCase(clean.name())) {
            throw duplicateName();
        }
        if (clean.taxId() != null && suppliers.existsByTaxIdIgnoreCase(clean.taxId())) {
            throw duplicateTaxId();
        }
        return save(new Supplier(clean.name(), clean.taxId(), clean.contactName(), clean.phone(), clean.email(),
                clean.address(), userId, clock.instant()));
    }

    @Transactional
    public Supplier update(long id, Data data, long userId) {
        Data clean = clean(data);
        Supplier supplier = get(id);
        if (suppliers.existsByNameIgnoreCaseAndIdNot(clean.name(), id)) {
            throw duplicateName();
        }
        if (clean.taxId() != null && suppliers.existsByTaxIdIgnoreCaseAndIdNot(clean.taxId(), id)) {
            throw duplicateTaxId();
        }
        supplier.edit(clean.name(), clean.taxId(), clean.contactName(), clean.phone(), clean.email(),
                clean.address(), userId, clock.instant());
        return save(supplier);
    }

    @Transactional
    public Supplier setActive(long id, boolean active, long userId) {
        Supplier supplier = get(id);
        supplier.setActive(active, userId, clock.instant());
        return save(supplier);
    }

    private Supplier save(Supplier supplier) {
        try {
            return suppliers.saveAndFlush(supplier);
        } catch (DataIntegrityViolationException e) {
            // Dos altas simultáneas con el mismo nombre o la misma identificación: las dos restricciones únicas de la base
            // son la red de seguridad de las comprobaciones de arriba.
            String detail = String.valueOf(e.getMostSpecificCause().getMessage());
            throw detail.contains("uq_supplier_tax_id") ? duplicateTaxId() : duplicateName();
        }
    }

    private static Data clean(Data data) {
        String name = text(data.name(), MAX_NAME, "El nombre del proveedor");
        if (name == null) {
            throw BusinessException.rule("El nombre del proveedor es obligatorio (máximo " + MAX_NAME + " caracteres).");
        }
        return new Data(name, text(data.taxId(), MAX_TAX_ID, "La identificación tributaria"),
                text(data.contactName(), MAX_CONTACT, "El contacto"), text(data.phone(), MAX_PHONE, "El teléfono"),
                text(data.email(), MAX_EMAIL, "El correo"), text(data.address(), MAX_ADDRESS, "La dirección"));
    }

    /** Recorta; vacío pasa a nulo. */
    private static String text(String value, int max, String label) {
        String trimmed = value == null ? "" : value.trim();
        if (trimmed.length() > max) {
            throw BusinessException.rule(label + " admite máximo " + max + " caracteres.");
        }
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static BusinessException duplicateName() {
        return BusinessException.coded(HttpStatus.CONFLICT, "DUPLICATE", DUPLICATE_NAME);
    }

    private static BusinessException duplicateTaxId() {
        return BusinessException.coded(HttpStatus.CONFLICT, "DUPLICATE_TAX_ID", DUPLICATE_TAX_ID);
    }
}
