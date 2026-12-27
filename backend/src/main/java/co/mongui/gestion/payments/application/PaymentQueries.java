package co.mongui.gestion.payments.application;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import co.mongui.gestion.accounts.application.AccountService;
import co.mongui.gestion.accounts.domain.Account;
import co.mongui.gestion.accounts.domain.CommandItem;
import co.mongui.gestion.accounts.infrastructure.AccountRepository;
import co.mongui.gestion.accounts.infrastructure.CommandItemRepository;
import co.mongui.gestion.payments.domain.Payment;
import co.mongui.gestion.payments.infrastructure.PaymentRepository;
import co.mongui.gestion.shared.error.BusinessException;
import co.mongui.gestion.users.domain.AppUser;
import co.mongui.gestion.users.infrastructure.AppUserRepository;

/** The balance of an account and its payments, as the charge window shows them. Read only. */
@Service
public class PaymentQueries {

    public record Abono(Payment payment, String cashier) {
    }

    public record Statement(Account account, long total, long paid, long balance, List<Abono> payments,
            Map<String, String> methodNames, boolean partialEnabled) {
    }

    private final AccountRepository accounts;
    private final CommandItemRepository items;
    private final PaymentRepository payments;
    private final AppUserRepository users;
    private final PaymentReceiptService receipts;
    private final PaymentService charges;

    public PaymentQueries(AccountRepository accounts, CommandItemRepository items, PaymentRepository payments,
            AppUserRepository users, PaymentReceiptService receipts, PaymentService charges) {
        this.accounts = accounts;
        this.items = items;
        this.payments = payments;
        this.users = users;
        this.receipts = receipts;
        this.charges = charges;
    }

    /** One snapshot for the version, the total and the payments, so the three never disagree. */
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Statement statement(long accountId) {
        Account account = accounts.findById(accountId)
                .orElseThrow(() -> BusinessException.notFound(AccountService.NOT_FOUND));
        List<Payment> all = payments.findByAccountIdOrderByIdAsc(accountId);
        long total = items.findByAccountIdOrderByIdAsc(accountId).stream().mapToLong(CommandItem::subtotal).sum();
        long paid = all.stream().filter(p -> !p.isVoided()).mapToLong(Payment::getTotal).sum();
        Map<Long, String> names = new java.util.HashMap<>();
        users.findAllById(all.stream().map(Payment::getCashierId).filter(java.util.Objects::nonNull).distinct().toList())
                .forEach((AppUser u) -> names.put(u.getId(), u.getFullName()));
        List<Abono> abonos = all.stream().map(p -> new Abono(p, names.getOrDefault(p.getCashierId(), ""))).toList();
        return new Statement(account, total, paid, total - paid, abonos, receipts.methodNames(all),
                charges.partialPaymentsEnabled());
    }
}
